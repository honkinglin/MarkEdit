// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  DropboxAuthError,
  DropboxClient,
  authorizationUrl,
  completeAuthorization,
  headerArg,
} from './dropbox';
import type { DropboxTokens } from './dropbox';
import { FAKE_CODE, FakeDropbox } from './fakeDropbox';

const REDIRECT = 'https://markedit.test/';

async function connect(fake: FakeDropbox) {
  const url = new URL(await authorizationUrl('app-key', REDIRECT, '#/doc/a'));
  const state = url.searchParams.get('state')!;
  const result = await completeAuthorization(
    'app-key',
    REDIRECT,
    `?code=${FAKE_CODE}&state=${state}`,
    fake.fetch,
  );
  return result!;
}

describe('Dropbox authorization', () => {
  it('uses PKCE and an offline token, then returns to the saved route', async () => {
    const url = new URL(await authorizationUrl('app-key', REDIRECT, '#/doc/a'));
    expect(url.origin + url.pathname).toBe('https://www.dropbox.com/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'app-key',
      response_type: 'code',
      code_challenge_method: 'S256',
      token_access_type: 'offline',
      redirect_uri: REDIRECT,
    });
    expect(url.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);

    const result = await connect(new FakeDropbox());
    expect(result.returnTo).toBe('#/doc/a');
    expect(result.tokens).toMatchObject({ refreshToken: 'fake-refresh' });
  });

  it('ignores redirects it did not start and reports a denied request', async () => {
    const fake = new FakeDropbox();
    expect(
      await completeAuthorization('k', REDIRECT, '?code=x&state=other', fake.fetch),
    ).toBeNull();
    expect(await completeAuthorization('k', REDIRECT, '', fake.fetch)).toBeNull();
    const url = new URL(await authorizationUrl('k', REDIRECT, ''));
    await expect(
      completeAuthorization(
        'k',
        REDIRECT,
        `?error=access_denied&state=${url.searchParams.get('state')}`,
        fake.fetch,
      ),
    ).rejects.toBeInstanceOf(DropboxAuthError);
  });
});

describe('DropboxClient', () => {
  async function client(fake = new FakeDropbox()) {
    const { tokens } = await connect(fake);
    const saved: DropboxTokens[] = [];
    return {
      fake,
      saved,
      dropbox: new DropboxClient('app-key', tokens, (t) => saved.push(t), fake.fetch),
    };
  }

  it('escapes non-ASCII text in the argument header', () => {
    expect(headerArg({ path: '/笔记 é.md' })).toBe('{"path":"/\\u7b14\\u8bb0 \\u00e9.md"}');
  });

  it('lists every page and round-trips Unicode files', async () => {
    const { fake, dropbox } = await client();
    fake.put('/a.md', 'A');
    fake.put('/Notes/b.md', 'B');
    fake.put('/c.md', 'C');
    const uploaded = await dropbox.upload('/笔记.md', new TextEncoder().encode('你好'), {
      kind: 'add',
    });
    expect(uploaded.name).toBe('笔记.md');
    expect((await dropbox.listFiles()).map((file) => file.path).sort()).toEqual([
      '/Notes/b.md',
      '/a.md',
      '/c.md',
      '/笔记.md',
    ]);
    expect(new TextDecoder().decode(await dropbox.download(uploaded.id))).toBe('你好');
  });

  it('keeps both versions when an update names a stale revision', async () => {
    const { fake, dropbox } = await client();
    const first = await dropbox.upload('/Plan.md', new TextEncoder().encode('one'), {
      kind: 'add',
    });
    fake.put('/Plan.md', 'changed elsewhere');
    const copy = await dropbox.upload('/Plan.md', new TextEncoder().encode('mine'), {
      kind: 'update',
      rev: first.rev,
    });
    expect(copy.path).not.toBe('/Plan.md');
    expect(fake.text('/Plan.md')).toBe('changed elsewhere');
    expect(fake.text(copy.path)).toBe('mine');
  });

  it('refreshes an expired token once and saves it', async () => {
    const { fake, dropbox, saved } = await client();
    fake.expireTokens();
    await dropbox.listFiles();
    expect(saved).toHaveLength(1);
    expect(fake.calls.filter((call) => call === 'oauth2/token')).toHaveLength(2);
  });

  it('asks to reconnect when the refresh token was revoked', async () => {
    const fake = new FakeDropbox();
    const dropbox = new DropboxClient(
      'app-key',
      { accessToken: 'gone', refreshToken: 'revoked', expiresAt: 0 },
      () => undefined,
      fake.fetch,
    );
    await expect(dropbox.listFiles()).rejects.toBeInstanceOf(DropboxAuthError);
  });

  it('treats deleting a missing file as done', async () => {
    const { dropbox } = await client();
    await expect(dropbox.remove('/missing.md')).resolves.toBeUndefined();
  });
});
