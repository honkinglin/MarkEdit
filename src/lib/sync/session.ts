/**
 * Everything sync does at run time, in one module the app loads only when
 * Dropbox is (being) connected, so visitors who never sync never download the
 * client or the engine.
 */
import {
  DropboxAuthError,
  DropboxClient,
  authorizationUrl,
  completeAuthorization,
} from './dropbox';
import type { DropboxTokens } from './dropbox';
import { SyncPausedError, syncOnce } from './engine';
import type { AssetStore, LocalLibrary, SyncReport } from './engine';

export { authorizationUrl, completeAuthorization };

type OnTokens = (tokens: DropboxTokens) => void;

export function account(appKey: string, tokens: DropboxTokens, onTokens: OnTokens) {
  return new DropboxClient(appKey, tokens, onTokens).account();
}

export function revoke(appKey: string, tokens: DropboxTokens, onTokens: OnTokens) {
  return new DropboxClient(appKey, tokens, onTokens).revoke();
}

export type SyncOutcome =
  | { ok: true; report: SyncReport }
  | { ok: false; status: 'reconnect' | 'paused' | 'offline' | 'error'; missing?: number };

/** One pass; failures are described rather than thrown. */
export async function run(
  appKey: string,
  tokens: DropboxTokens,
  onTokens: OnTokens,
  library: LocalLibrary,
  assets: AssetStore,
): Promise<SyncOutcome> {
  try {
    const report = await syncOnce(new DropboxClient(appKey, tokens, onTokens), library, assets);
    return { ok: true, report };
  } catch (error) {
    if (error instanceof DropboxAuthError) return { ok: false, status: 'reconnect' };
    if (error instanceof SyncPausedError)
      return { ok: false, status: 'paused', missing: error.missing };
    return {
      ok: false,
      status: !navigator.onLine || error instanceof TypeError ? 'offline' : 'error',
    };
  }
}
