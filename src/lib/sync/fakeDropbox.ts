/**
 * An in-memory stand-in for the Dropbox endpoints the sync client uses, for unit
 * and end-to-end tests. It follows Dropbox's rules where sync depends on them:
 * revisions, `update` uploads that keep both versions on a stale revision,
 * automatic renames on name clashes, case-insensitive paths, and token expiry.
 * Test-only: the app never imports it.
 */

import { headerArg } from './dropbox';

export const FAKE_CODE = 'fake-authorization-code';

interface FakeFile {
  id: string;
  path: string;
  data: Uint8Array;
  rev: string;
  modified: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const failure = (summary: string, status = 409) =>
  json({ error_summary: summary, error: { '.tag': summary.split('/')[0] } }, status);

export class FakeDropbox {
  files = new Map<string, FakeFile>();
  /** Requests received, as `endpoint` names, for assertions. */
  calls: string[] = [];
  private tokens = new Set<string>();
  private counter = 0;
  private pageSize: number;

  constructor(options: { pageSize?: number } = {}) {
    this.pageSize = options.pageSize ?? 2;
  }

  private next(prefix: string) {
    this.counter += 1;
    return `${prefix}${this.counter.toString(16).padStart(9, '0')}`;
  }
  /** Makes every issued access token invalid, as if they expired. */
  expireTokens() {
    this.tokens.clear();
  }

  find(path: string) {
    if (path.startsWith('id:')) return this.files.get(path);
    const lower = path.toLowerCase();
    return [...this.files.values()].find((file) => file.path.toLowerCase() === lower);
  }
  /** Adds or replaces a file as if another device had written it. */
  put(path: string, text: string) {
    const existing = this.find(path);
    const file: FakeFile = {
      id: existing?.id ?? this.next('id:'),
      path: existing?.path ?? path,
      data: new TextEncoder().encode(text),
      rev: this.next('rev'),
      modified: new Date().toISOString(),
    };
    this.files.set(file.id, file);
    return file;
  }
  text(path: string) {
    const file = this.find(path);
    return file ? new TextDecoder().decode(file.data) : undefined;
  }
  paths() {
    return [...this.files.values()].map((file) => file.path).sort();
  }
  rename(from: string, to: string) {
    const file = this.find(from)!;
    file.path = to;
  }
  delete(path: string) {
    const file = this.find(path);
    if (file) this.files.delete(file.id);
  }

  private free(path: string, suffix = '') {
    const slash = path.lastIndexOf('/');
    const dot = path.lastIndexOf('.');
    const [base, ext] = dot > slash ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
    const candidate = (index: number) => `${base}${suffix}${index ? ` (${index})` : ''}${ext}`;
    let index = suffix ? 0 : 1;
    if (!suffix && !this.find(path)) return path;
    while (this.find(candidate(index))) index += 1;
    return candidate(index);
  }

  private metadata(file: FakeFile) {
    return {
      '.tag': 'file',
      id: file.id,
      name: file.path.slice(file.path.lastIndexOf('/') + 1),
      path_display: file.path,
      path_lower: file.path.toLowerCase(),
      rev: file.rev,
      server_modified: file.modified,
      size: file.data.length,
    };
  }

  /** Handles one request; use as `fetch` or from a Playwright route. */
  async handle(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
  ) {
    const { pathname, hostname } = new URL(url);
    const endpoint = pathname.replace(/^\/(2\/)?/, '');
    this.calls.push(endpoint);
    const headers = Object.fromEntries(
      Object.entries(init.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
    );
    const bodyText = async () =>
      typeof init.body === 'string'
        ? init.body
        : init.body instanceof Uint8Array
          ? new TextDecoder().decode(init.body)
          : init.body
            ? await new Response(init.body as BodyInit).text()
            : '';

    if (endpoint === 'oauth2/token') {
      const params = new URLSearchParams(await bodyText());
      const grant = params.get('grant_type');
      if (grant === 'authorization_code' && params.get('code') !== FAKE_CODE)
        return json({ error: 'invalid_grant', error_description: 'code doesn’t exist' }, 400);
      if (grant === 'refresh_token' && params.get('refresh_token') !== 'fake-refresh')
        return json({ error: 'invalid_grant', error_description: 'refresh token is invalid' }, 400);
      const token = this.next('access-');
      this.tokens.add(token);
      return json({
        access_token: token,
        expires_in: 14400,
        token_type: 'bearer',
        ...(grant === 'authorization_code' && { refresh_token: 'fake-refresh' }),
      });
    }

    const auth = headers.authorization?.replace(/^Bearer /, '');
    if (!auth || !this.tokens.has(auth))
      return json(
        { error_summary: 'expired_access_token/', error: { '.tag': 'expired_access_token' } },
        401,
      );

    if (hostname.startsWith('content.')) {
      const arg = JSON.parse(headers['dropbox-api-arg'] ?? '{}') as {
        path: string;
        mode?: string | { '.tag': string; update: string };
      };
      if (endpoint === 'files/download') {
        const file = this.find(arg.path);
        if (!file) return failure('path/not_found/');
        return new Response(file.data.slice(), {
          headers: { 'Dropbox-API-Result': headerArg(this.metadata(file)) },
        });
      }
      if (endpoint === 'files/upload') {
        const data =
          init.body instanceof Uint8Array
            ? init.body
            : new Uint8Array(await new Response(init.body as BodyInit).arrayBuffer());
        const existing = this.find(arg.path);
        const update = typeof arg.mode === 'object' ? arg.mode.update : null;
        let target = arg.path;
        if (existing && !(update && existing.rev === update))
          target = update ? this.free(arg.path, ' (conflicted copy)') : this.free(arg.path);
        const keep = existing && target === arg.path ? existing : undefined;
        const file: FakeFile = {
          id: keep?.id ?? this.next('id:'),
          path: keep?.path ?? target,
          data,
          rev: this.next('rev'),
          modified: new Date().toISOString(),
        };
        this.files.set(file.id, file);
        return json(this.metadata(file));
      }
    }

    const arg = JSON.parse((await bodyText()) || 'null') as Record<string, unknown> | null;
    switch (endpoint) {
      case 'files/list_folder':
      case 'files/list_folder/continue': {
        const all = [...this.files.values()].sort((a, b) => a.path.localeCompare(b.path));
        const start = endpoint === 'files/list_folder' ? 0 : Number(arg?.cursor);
        const entries = all.slice(start, start + this.pageSize).map((file) => this.metadata(file));
        const more = start + this.pageSize < all.length;
        return json({ entries, cursor: String(start + this.pageSize), has_more: more });
      }
      case 'files/move_v2': {
        const file = this.find(String(arg?.from_path));
        if (!file) return failure('from_lookup/not_found/');
        const to = String(arg?.to_path);
        file.path = to.toLowerCase() === file.path.toLowerCase() ? to : this.free(to);
        return json({ metadata: this.metadata(file) });
      }
      case 'files/delete_v2': {
        const file = this.find(String(arg?.path));
        if (!file) return failure('path_lookup/not_found/');
        this.files.delete(file.id);
        return json({ metadata: this.metadata(file) });
      }
      case 'users/get_current_account':
        return json({ email: 'writer@example.com', name: { display_name: 'Test Writer' } });
      case 'auth/token/revoke':
        this.tokens.delete(auth);
        return new Response(null);
    }
    return failure('unknown_endpoint/', 400);
  }

  /** A `fetch` that answers from this fake. */
  fetch = (input: RequestInfo | URL, init?: RequestInit) =>
    this.handle(String(input instanceof Request ? input.url : input), {
      method: init?.method,
      headers: init?.headers as Record<string, string> | undefined,
      body: init?.body,
    });
}
