import { useCallback, useEffect, useRef, useState } from 'react';
import { getAsset, putAsset } from '../lib/assets';
import {
  DropboxAuthError,
  DropboxClient,
  authorizationUrl,
  completeAuthorization,
} from '../lib/sync/dropbox';
import type { DropboxTokens } from '../lib/sync/dropbox';
import { SyncPausedError, syncOnce } from '../lib/sync/engine';
import type { AssetStore, LocalChange, SyncDocument, SyncReport } from '../lib/sync/engine';

/**
 * Set at build time; without it the sync option is not offered. End-to-end tests
 * of a build without a key provide one through an init script (pages and links
 * cannot set it).
 */
const APP_KEY =
  (import.meta.env.VITE_DROPBOX_APP_KEY as string | undefined)?.trim() ||
  ((globalThis as { __MARKEDIT_TEST_DROPBOX_KEY__?: string }).__MARKEDIT_TEST_DROPBOX_KEY__ ?? '');
const STORAGE_KEY = 'markedit-dropbox';
const INTERVAL = 60_000;
const AFTER_EDIT = 3_000;

export type SyncStatus =
  | 'unavailable'
  | 'off'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'reconnect'
  | 'paused';

export interface SyncState {
  status: SyncStatus;
  email: string | null;
  lastSyncedAt: number | null;
  /** Files missing from Dropbox when sync paused. */
  missing?: number;
}

interface Saved {
  tokens: DropboxTokens;
  email: string | null;
  lastSyncedAt: number | null;
}
function readSaved(): Saved | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Saved | null;
    return value?.tokens?.refreshToken ? value : null;
  } catch {
    return null;
  }
}
function writeSaved(update: Partial<Saved>) {
  const saved = readSaved();
  if (!saved && !update.tokens) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, ...update }));
}

const assets: AssetStore = {
  async get(path) {
    const asset = await getAsset(path);
    return asset && { type: asset.type, data: asset.data };
  },
  async put(path, type, data) {
    await putAsset({ path, type, data, createdAt: Date.now() });
  },
};
const redirectUri = () => `${window.location.origin}/`;

function client(saved: Saved) {
  return new DropboxClient(APP_KEY, saved.tokens, (tokens) => writeSaved({ tokens }));
}

/**
 * Keeps the library in step with a Dropbox app folder: after connecting, on
 * load, a few seconds after local edits, when the window regains focus or the
 * network returns, and every minute while visible. Passes never overlap, even
 * across tabs.
 */
export function useSync({
  ready,
  changeSignal,
  syncDocuments,
  applySync,
  unlinkSync,
  onReport,
}: {
  ready: boolean;
  /** Changes whenever local documents were saved. */
  changeSignal: number;
  syncDocuments: () => Promise<SyncDocument[]>;
  applySync: (changes: LocalChange[]) => Promise<void>;
  unlinkSync: () => Promise<boolean>;
  onReport: (report: SyncReport) => void;
}) {
  const [state, setState] = useState<SyncState>(() => {
    const saved = readSaved();
    return {
      status: !APP_KEY ? 'unavailable' : saved ? 'synced' : 'off',
      email: saved?.email ?? null,
      lastSyncedAt: saved?.lastSyncedAt ?? null,
    };
  });
  const running = useRef<Promise<void> | null>(null);
  const callbacks = useRef({ syncDocuments, applySync, unlinkSync, onReport });
  callbacks.current = { syncDocuments, applySync, unlinkSync, onReport };

  const pass = useCallback(async () => {
    const saved = readSaved();
    if (!APP_KEY || !saved) return;
    setState((value) => ({ ...value, status: 'syncing' }));
    try {
      const report = await syncOnce(
        client(saved),
        { list: callbacks.current.syncDocuments, apply: callbacks.current.applySync },
        assets,
      );
      const lastSyncedAt = Date.now();
      writeSaved({ lastSyncedAt });
      setState((value) => ({ ...value, status: 'synced', lastSyncedAt, missing: undefined }));
      callbacks.current.onReport(report);
    } catch (error) {
      const status: SyncStatus =
        error instanceof DropboxAuthError
          ? 'reconnect'
          : error instanceof SyncPausedError
            ? 'paused'
            : !navigator.onLine || error instanceof TypeError
              ? 'offline'
              : 'error';
      setState((value) => ({
        ...value,
        status,
        missing: error instanceof SyncPausedError ? error.missing : undefined,
      }));
    }
  }, []);

  /** Runs a pass unless one is running here or in another tab. */
  const syncNow = useCallback(() => {
    if (running.current || !readSaved()) return running.current ?? Promise.resolve();
    const locks = navigator.locks;
    const job = (
      locks
        ? locks.request('markedit-sync', { ifAvailable: true }, (lock) => lock && pass())
        : pass()
    ).finally(() => (running.current = null));
    running.current = job as Promise<void>;
    return running.current;
  }, [pass]);

  // Finish a redirect from Dropbox.
  useEffect(() => {
    if (!ready || !APP_KEY) return;
    const search = window.location.search;
    if (!new URLSearchParams(search).has('state')) return;
    let cancelled = false;
    setState((value) => ({ ...value, status: 'connecting' }));
    void (async () => {
      try {
        const result = await completeAuthorization(APP_KEY, redirectUri(), search);
        if (cancelled) return;
        window.history.replaceState(
          null,
          '',
          window.location.pathname + (result?.returnTo ?? window.location.hash),
        );
        if (!result) {
          setState((value) => ({ ...value, status: readSaved() ? 'synced' : 'off' }));
          return;
        }
        // A new connection pairs documents afresh, by name and content.
        await callbacks.current.unlinkSync();
        writeSaved({ tokens: result.tokens, email: null, lastSyncedAt: null });
        const saved = readSaved()!;
        const account = await client(saved)
          .account()
          .catch(() => null);
        writeSaved({ email: account?.email ?? null });
        setState({ status: 'synced', email: account?.email ?? null, lastSyncedAt: null });
        await syncNow();
      } catch {
        if (!cancelled) setState((value) => ({ ...value, status: 'error' }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, syncNow]);

  // Regular passes.
  useEffect(() => {
    if (!ready || state.status === 'off' || state.status === 'unavailable') return;
    if (state.status === 'reconnect' || state.status === 'connecting' || state.status === 'paused')
      return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, INTERVAL);
    const wake = () => {
      if (document.visibilityState === 'visible') void syncNow();
    };
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [ready, state.status, syncNow]);

  // Shortly after local edits are saved (and once when the library opens).
  // Not while waiting for the user (reconnect) or after a safety pause.
  const connected = !['off', 'unavailable', 'reconnect', 'paused', 'connecting'].includes(
    state.status,
  );
  useEffect(() => {
    if (!ready || !connected) return;
    const timer = setTimeout(() => void syncNow(), AFTER_EDIT);
    return () => clearTimeout(timer);
  }, [ready, connected, changeSignal, syncNow]);

  const connect = useCallback(async () => {
    if (!APP_KEY) return;
    setState((value) => ({ ...value, status: 'connecting' }));
    window.location.assign(await authorizationUrl(APP_KEY, redirectUri(), window.location.hash));
  }, []);

  const disconnect = useCallback(async () => {
    const saved = readSaved();
    await running.current?.catch(() => undefined);
    if (saved) await client(saved).revoke();
    localStorage.removeItem(STORAGE_KEY);
    await callbacks.current.unlinkSync();
    setState({ status: 'off', email: null, lastSyncedAt: null });
  }, []);

  return { state, connect, disconnect, syncNow };
}
