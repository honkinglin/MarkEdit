/**
 * A small Dropbox client for the browser: OAuth 2 with PKCE (no secret, no server)
 * and the handful of file endpoints sync needs. The app uses an "App folder", so
 * every path is relative to /Apps/<app name>/ in the user's Dropbox.
 */

const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';
const PENDING_KEY = 'markedit-dropbox-pending';

export interface DropboxTokens {
  accessToken: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
  refreshToken: string;
}

export interface RemoteFile {
  id: string;
  /** As displayed, e.g. `/Notes/Plan.md`. */
  path: string;
  name: string;
  rev: string;
  modified: string;
}

/** Any failed Dropbox call. `tag` is the error's `.tag` path, e.g. `path/not_found`. */
export class DropboxError extends Error {
  constructor(
    readonly status: number,
    readonly tag: string,
    message: string,
  ) {
    super(message);
  }
}
/** The saved authorization no longer works; the user has to connect again. */
export class DropboxAuthError extends DropboxError {}

type Fetch = typeof fetch;

function base64Url(bytes: Uint8Array) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomString(bytes: number) {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** HTTP headers are ASCII; Dropbox expects other characters as JSON `\u` escapes. */
export function headerArg(value: unknown) {
  return JSON.stringify(value).replace(
    /[\u007f-￿]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * Creates the authorization URL and remembers the PKCE verifier for this tab.
 * `returnTo` is restored after Dropbox redirects back (the hash route is lost).
 */
export async function authorizationUrl(appKey: string, redirectUri: string, returnTo: string) {
  const verifier = randomString(48);
  const state = randomString(16);
  const challenge = base64Url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, returnTo }));
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: appKey,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: redirectUri,
    token_access_type: 'offline',
    state,
  }).toString();
  return url.toString();
}

function tokensFrom(body: Record<string, unknown>, refreshToken?: string): DropboxTokens {
  if (typeof body.access_token !== 'string')
    throw new DropboxError(400, 'token', 'Dropbox did not return an access token.');
  const refresh = typeof body.refresh_token === 'string' ? body.refresh_token : refreshToken;
  if (!refresh) throw new DropboxError(400, 'token', 'Dropbox did not return a refresh token.');
  const seconds = typeof body.expires_in === 'number' ? body.expires_in : 3600;
  // Refresh a minute early so a request never starts with a token about to expire.
  return {
    accessToken: body.access_token,
    refreshToken: refresh,
    expiresAt: Date.now() + (seconds - 60) * 1000,
  };
}

async function tokenRequest(fetcher: Fetch, params: Record<string, string>) {
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const tag = typeof body.error === 'string' ? body.error : 'token';
    const message =
      typeof body.error_description === 'string'
        ? body.error_description
        : `Dropbox ${response.status}`;
    // invalid_grant: the refresh token was revoked or the app was removed.
    throw response.status === 400 || response.status === 401
      ? new DropboxAuthError(response.status, tag, message)
      : new DropboxError(response.status, tag, message);
  }
  return body;
}

/**
 * Finishes the redirect from Dropbox. Returns null when the URL is not a Dropbox
 * redirect for this tab; throws when Dropbox reported an error.
 */
export async function completeAuthorization(
  appKey: string,
  redirectUri: string,
  search: string,
  fetcher: Fetch = fetch,
): Promise<{ tokens: DropboxTokens; returnTo: string } | null> {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  if (!state) return null;
  const pending = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as {
        verifier: string;
        state: string;
        returnTo: string;
      } | null;
    } catch {
      return null;
    }
  })();
  if (!pending || pending.state !== state) return null;
  sessionStorage.removeItem(PENDING_KEY);
  const error = params.get('error');
  if (error) throw new DropboxAuthError(400, error, params.get('error_description') ?? error);
  const code = params.get('code');
  if (!code) return null;
  const body = await tokenRequest(fetcher, {
    code,
    grant_type: 'authorization_code',
    code_verifier: pending.verifier,
    client_id: appKey,
    redirect_uri: redirectUri,
  });
  return { tokens: tokensFrom(body), returnTo: pending.returnTo };
}

function remoteFile(entry: Record<string, unknown>): RemoteFile {
  return {
    id: String(entry.id),
    path: String(entry.path_display),
    name: String(entry.name),
    rev: String(entry.rev),
    modified: String(entry.server_modified),
  };
}

export type UploadMode = { kind: 'add' } | { kind: 'update'; rev: string };

export class DropboxClient {
  private refreshing: Promise<void> | null = null;

  constructor(
    private appKey: string,
    private tokens: DropboxTokens,
    /** Called with new tokens after a refresh, to persist them. */
    private onTokens: (tokens: DropboxTokens) => void,
    private fetcher: Fetch = (...args) => fetch(...args),
  ) {}

  private async refresh() {
    this.refreshing ??= tokenRequest(this.fetcher, {
      grant_type: 'refresh_token',
      refresh_token: this.tokens.refreshToken,
      client_id: this.appKey,
    })
      .then((body) => {
        this.tokens = tokensFrom(body, this.tokens.refreshToken);
        this.onTokens(this.tokens);
      })
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** Sends a request with a fresh token, refreshing once if Dropbox rejects it. */
  private async send(url: string, init: RequestInit, retried = false): Promise<Response> {
    if (Date.now() >= this.tokens.expiresAt) await this.refresh();
    const response = await this.fetcher(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${this.tokens.accessToken}` },
    });
    if (response.status === 401 && !retried) {
      await this.refresh();
      return this.send(url, init, true);
    }
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      let tag = String(response.status);
      let summary = text;
      try {
        const body = JSON.parse(text) as { error_summary?: string; error?: unknown };
        summary = body.error_summary ?? text;
        tag = (body.error_summary ?? tag).replace(/\/\.*$/, '').replace(/\/+$/, '');
      } catch {
        /* Not JSON. */
      }
      const ErrorType = response.status === 401 ? DropboxAuthError : DropboxError;
      throw new ErrorType(response.status, tag, summary || `Dropbox ${response.status}`);
    }
    return response;
  }

  private async rpc<T>(endpoint: string, argument: unknown): Promise<T> {
    const response = await this.send(`${API}/${endpoint}`, {
      method: 'POST',
      headers: argument === undefined ? {} : { 'Content-Type': 'application/json' },
      body: argument === undefined ? undefined : JSON.stringify(argument),
    });
    return (await response.json()) as T;
  }

  /** Every file in the app folder, including subfolders. */
  async listFiles(): Promise<RemoteFile[]> {
    type Page = { entries: Record<string, unknown>[]; cursor: string; has_more: boolean };
    let page = await this.rpc<Page>('files/list_folder', { path: '', recursive: true });
    const files = page.entries;
    while (page.has_more) {
      page = await this.rpc<Page>('files/list_folder/continue', { cursor: page.cursor });
      files.push(...page.entries);
    }
    return files.filter((entry) => entry['.tag'] === 'file').map(remoteFile);
  }

  async download(path: string): Promise<ArrayBuffer> {
    const response = await this.send(`${CONTENT}/files/download`, {
      method: 'POST',
      headers: { 'Dropbox-API-Arg': headerArg({ path }) },
    });
    return response.arrayBuffer();
  }

  /**
   * Uploads a file. `update` only replaces the revision it names; if the file
   * changed meanwhile Dropbox keeps both and returns the renamed copy.
   */
  async upload(path: string, data: BodyInit, mode: UploadMode): Promise<RemoteFile> {
    const response = await this.send(`${CONTENT}/files/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': headerArg({
          path,
          mode: mode.kind === 'add' ? 'add' : { '.tag': 'update', update: mode.rev },
          autorename: true,
          mute: true,
        }),
      },
      body: data,
    });
    return remoteFile((await response.json()) as Record<string, unknown>);
  }

  async move(from: string, to: string): Promise<RemoteFile> {
    const result = await this.rpc<{ metadata: Record<string, unknown> }>('files/move_v2', {
      from_path: from,
      to_path: to,
      autorename: true,
    });
    return remoteFile(result.metadata);
  }

  /** Moves a file to Dropbox's deleted files, where it can still be restored. */
  async remove(path: string) {
    try {
      await this.rpc('files/delete_v2', { path });
    } catch (error) {
      if (error instanceof DropboxError && error.tag.startsWith('path_lookup/not_found')) return;
      throw error;
    }
  }

  async account(): Promise<{ email: string; name: string }> {
    const body = await this.rpc<{ email: string; name: { display_name: string } }>(
      'users/get_current_account',
      undefined,
    );
    return { email: body.email, name: body.name.display_name };
  }

  /** Revokes the token so this browser's access ends at Dropbox too. */
  async revoke() {
    await this.rpc('auth/token/revoke', undefined).catch(() => undefined);
  }
}
