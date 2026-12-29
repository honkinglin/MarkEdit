import { replaceMatches } from '../lib/findReplace';
import type { LocalChange, SyncDocument } from '../lib/sync/engine';
import { messages } from '../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DRAFT_KEY } from '../lib/draft';
import { ConflictError, openRepository } from '../lib/documents';
import type {
  DocumentInput,
  DocumentMeta,
  DocumentRecord,
  DocumentRepository,
} from '../lib/documents';
import { clearRescue, readRescues, resolveRescue, writeRescue } from '../lib/rescue';

/** What happened to edits rescued from the previous visit. */
export type Recovered = { kind: 'applied' | 'copied'; name: string } | null;

/** `initialId` selects that document on load when it exists and is not in the trash. */
export function useWorkspace(initialId: string | null = null) {
  const preferred = useRef(initialId);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [active, setActive] = useState<DocumentRecord | null>(null);
  const [status, setStatus] = useState<'loading' | 'saved' | 'pending' | 'saving' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  /** An action the person started is running; background sync leaves the inputs usable. */
  const [locked, setLocked] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [recovered, setRecovered] = useState<Recovered>(null);
  // A copy is made once per rescued document, even if loading runs twice.
  const copiedRescues = useRef(new Set<string>());
  const repository = useRef<DocumentRepository | null>(null);
  const current = useRef<DocumentRecord | null>(null);
  const dirty = useRef(false);
  const conflicted = useRef(false);
  const saving = useRef(false);
  const tail = useRef(Promise.resolve());
  const channel = useRef<BroadcastChannel | null>(null);
  const actionLock = useRef(false);
  /** Typing that arrived while an action held the lock, with the text it started from. */
  const held = useRef<{ id: string; base: DocumentInput; patch: Partial<DocumentInput> } | null>(
    null,
  );

  /** Displays a document with any held typing, so inputs never fall back to older text. */
  const show = useCallback((doc: DocumentRecord | null) => {
    const typed = held.current;
    setActive(doc && typed?.id === doc.id ? { ...doc, ...typed.patch } : doc);
  }, []);
  const select = useCallback(
    (doc: DocumentRecord | null) => {
      current.current = doc;
      dirty.current = false;
      conflicted.current = false;
      setConflict(false);
      show(doc);
      setStatus('saved');
    },
    [show],
  );
  const refresh = useCallback(async () => {
    if (repository.current) setDocuments(await repository.current.list());
  }, []);
  const report = useCallback((reason: unknown) => {
    if (reason instanceof ConflictError) {
      conflicted.current = true;
      setConflict(true);
    }
    setStatus('error');
    setError(
      reason instanceof ConflictError
        ? reason.message
        : messages.operationFailed(reason instanceof Error ? reason.message : ''),
    );
  }, []);
  const notify = useCallback(() => {
    channel.current?.postMessage('changed');
  }, []);

  useEffect(() => {
    let disposed = false;
    let opened: DocumentRepository | null = null;
    setStatus('loading');
    void (async () => {
      try {
        opened = await openRepository();
        await opened.initialize(() => localStorage.getItem(DRAFT_KEY));
        // Edits that the last visit could not store in time.
        const pending: { doc: DocumentRecord; name: string; content: string }[] = [];
        let note: Recovered = null;
        for (const rescue of readRescues()) {
          const stored = await opened.get(rescue.id);
          const outcome = resolveRescue(rescue, stored);
          if (outcome === 'apply' && stored) {
            pending.push({ doc: stored, name: rescue.name, content: rescue.content });
            note = { kind: 'applied', name: rescue.name };
          } else if (outcome === 'copy' && !copiedRescues.current.has(rescue.id)) {
            copiedRescues.current.add(rescue.id);
            await opened.create({
              name: messages.recoveredFilename(rescue.name.replace(/\.md$/i, '')),
              content: rescue.content,
            });
            note = { kind: 'copied', name: rescue.name };
          }
          if (outcome !== 'apply') clearRescue(rescue.id);
        }
        const docs = await opened.list();
        if (disposed) {
          opened.close();
          return;
        }
        repository.current = opened;
        setDocuments(docs);
        const open = docs.filter((doc) => doc.deletedAt === null);
        const restored = pending.find((item) => item.doc.id === preferred.current) ?? pending[0];
        const first = restored?.doc ?? open.find((doc) => doc.id === preferred.current) ?? open[0];
        select(first ?? null);
        if (restored) {
          // Continue as unsaved edits so autosave stores them like any other change.
          current.current = { ...restored.doc, name: restored.name, content: restored.content };
          dirty.current = true;
          setActive(current.current);
          setStatus('pending');
        }
        // Other documents' rescued edits are saved straight away.
        for (const item of pending)
          if (item !== restored) {
            await opened.save({ ...item.doc, name: item.name, content: item.content });
            clearRescue(item.doc.id);
          }
        if (pending.length > 1) setDocuments(await opened.list());
        setRecovered(note);
        setError('');
      } catch (reason) {
        opened?.close();
        if (!disposed) report(reason);
      }
    })();
    return () => {
      disposed = true;
      opened?.close();
      repository.current = null;
    };
  }, [epoch, select, report]);

  const flush = useCallback(() => {
    const job = tail.current
      .then(async () => {
        if (conflicted.current) throw new ConflictError();
        const doc = current.current;
        const repo = repository.current;
        if (!repo) throw new Error(messages.theDocumentLibraryIsNotReady);
        if (!doc || !dirty.current) return;
        saving.current = true;
        setStatus('saving');
        try {
          const saved = await repo.save(doc);
          // Input may arrive while the transaction is pending. Carry its text forward with the new revision.
          if (current.current?.id === saved.id) {
            const changed =
              current.current.name !== doc.name || current.current.content !== doc.content;
            const next = { ...saved, name: current.current.name, content: current.current.content };
            current.current = next;
            dirty.current = changed;
            show(next);
            setStatus(changed ? 'pending' : 'saved');
            if (!changed) clearRescue(saved.id);
          }
          setError('');
          await refresh();
          notify();
        } finally {
          saving.current = false;
        }
      })
      .catch((reason: unknown) => {
        report(reason);
        throw reason;
      });
    tail.current = job.catch(() => undefined);
    return job;
  }, [refresh, notify, report, show]);

  useEffect(() => {
    if (status !== 'pending' || busy) return;
    const timer = setTimeout(() => {
      void flush().catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [active, status, busy, flush]);

  useEffect(() => {
    // Store unsaved text synchronously; IndexedDB may not finish before the page goes away.
    const rescue = () => {
      const typed = held.current;
      const doc =
        typed && current.current?.id === typed.id
          ? { ...current.current, ...typed.patch }
          : current.current;
      if ((!dirty.current && !typed) || !doc) return true;
      return writeRescue({
        id: doc.id,
        revision: doc.revision,
        name: doc.name,
        content: doc.content,
        savedAt: Date.now(),
      });
    };
    const guard = (event: BeforeUnloadEvent) => {
      // Only ask before leaving if the text could not be kept for the next visit.
      if (!rescue()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const onPageHide = () => {
      rescue();
    };
    const check = async () => {
      try {
        const repo = repository.current;
        if (!repo) return;
        await refresh();
        if (saving.current || actionLock.current) return;
        const doc = current.current;
        if (!doc) return;
        const remote = await repo.get(doc.id);
        // Recheck after await so fresh typing or a save cannot be overwritten.
        if (
          saving.current ||
          actionLock.current ||
          current.current?.id !== doc.id ||
          current.current.revision !== doc.revision
        )
          return;
        if (remote && remote.revision !== current.current.revision) {
          if (dirty.current) report(new ConflictError());
          else select(remote.deletedAt === null ? remote : null);
        }
      } catch (reason) {
        report(reason);
      }
    };
    const onFocus = () => {
      void check();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden' && dirty.current) {
        // Phones may discard hidden tabs without further events.
        rescue();
        void flush().catch(() => undefined);
      }
    };
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('markedit-workspace');
      channel.current.onmessage = onFocus;
    }
    window.addEventListener('focus', onFocus);
    window.addEventListener('beforeunload', guard);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      channel.current?.close();
      channel.current = null;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('beforeunload', guard);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [flush, refresh, report, select]);

  function edit(patch: Partial<DocumentInput>) {
    if (!current.current) return;
    if (actionLock.current) {
      // The action may replace the open document; keep the typing and apply it afterwards.
      const open = current.current;
      if (held.current?.id !== open.id)
        held.current = {
          id: open.id,
          base: { name: open.name, content: open.content, folder: open.folder },
          patch: {},
        };
      held.current.patch = { ...held.current.patch, ...patch };
      show(open);
      return;
    }
    current.current = { ...current.current, ...patch };
    dirty.current = true;
    setActive(current.current);
    setStatus(conflicted.current ? 'error' : 'pending');
  }
  /** Waits (up to 10 seconds) for a running action, for requests that must not be dropped. */
  async function idle(interval: number) {
    for (let waited = 0; actionLock.current && waited < 10_000; waited += interval)
      await new Promise((resolve) => setTimeout(resolve, interval));
  }
  async function action(
    run: (repo: DocumentRepository) => Promise<void>,
    skipSave = false,
    background = false,
  ) {
    if (actionLock.current) return false;
    actionLock.current = true;
    setBusy(true);
    // Disabling an input drops its focus, and with it whatever is typed next.
    if (!background) setLocked(true);
    try {
      if (!skipSave) await flush();
      else await tail.current;
      if (!repository.current) throw new Error(messages.theDocumentLibraryIsNotReady);
      await run(repository.current);
      await refresh();
      notify();
      setError('');
      return true;
    } catch (reason) {
      report(reason);
      return false;
    } finally {
      actionLock.current = false;
      setBusy(false);
      setLocked(false);
      replay();
    }
  }
  /** Applies typing held during an action to the document as the action left it. */
  function replay() {
    const typed = held.current;
    held.current = null;
    if (!typed) return;
    const fields = Object.keys(typed.patch) as (keyof DocumentInput)[];
    const open = current.current;
    if (open?.id === typed.id) {
      const moved = fields.some((field) => open[field] !== typed.base[field]);
      edit(typed.patch);
      // The action changed the same text underneath; let the person choose which to keep.
      if (moved) report(new ConflictError());
      return;
    }
    // Another document is open now; store the typing with the one it was meant for.
    const job = tail.current.then(async () => {
      const repo = repository.current;
      const stored = repo && (await repo.get(typed.id));
      if (!repo || !stored || stored.deletedAt !== null) return;
      if (fields.some((field) => stored[field] !== typed.base[field]))
        await repo.create({
          name: messages.conflictFilename(stored.name.replace(/\.md$/i, '')),
          content: typed.patch.content ?? stored.content,
          folder: stored.folder,
        });
      else await repo.save({ ...stored, ...typed.patch });
      await refresh();
      notify();
    });
    tail.current = job.catch(report);
  }
  return {
    documents,
    active,
    status,
    error,
    conflict,
    busy,
    locked,
    ready: !!repository.current,
    /** Set once when edits from the previous visit were restored. */
    recovered,
    /** The open document as of now, including edits not yet rendered. */
    peek: () => current.current,
    edit,
    flush,
    setError,
    retry: () =>
      repository.current ? void flush().catch(() => undefined) : setEpoch((value) => value + 1),
    /** `wanted` is asked again after waiting for a running action, in case it was overtaken. */
    switchDocument: async (id: string, wanted: () => boolean = () => true) => {
      if (actionLock.current) await idle(20);
      if (!wanted()) return false;
      return action(async (repo) => {
        const doc = await repo.get(id);
        if (!doc || doc.deletedAt !== null) throw new Error(messages.thisDocumentIsInTheTrash);
        select(doc);
      });
    },
    create: (input: DocumentInput = { name: messages.untitledMd, content: '' }) =>
      action(async (repo) => {
        select(await repo.create(input));
      }),
    /** Creates several documents and opens the first; resolves to them, or null on failure. */
    createMany: async (inputs: DocumentInput[]) => {
      const created: DocumentRecord[] = [];
      const ok = await action(async (repo) => {
        for (const input of inputs) created.push(await repo.create(input));
        if (created[0]) select(created[0]);
      });
      return ok ? created : null;
    },
    /** Sets tags or pinning on documents; `update` receives each stored record. */
    organize: (ids: readonly string[], update: (doc: DocumentRecord) => DocumentMeta) =>
      action(async (repo) => {
        for (const id of ids) {
          // The open document was just flushed, so its in-memory copy is current.
          const doc = id === current.current?.id ? current.current : await repo.get(id);
          if (!doc) continue;
          const next = await repo.setMeta(doc, update(doc));
          if (id === current.current?.id) select(next);
        }
      }),
    /** Updates links in every document, given the new text and how many changed; resolves to the count. */
    relink: async (update: (doc: DocumentRecord) => { text: string; count: number }) => {
      let count = 0;
      const ok = await action(async (repo) => {
        for (const stored of await repo.list()) {
          if (stored.deletedAt !== null) continue;
          const doc = stored.id === current.current?.id ? current.current : stored;
          const renamed = update(doc);
          if (renamed.text === doc.content) continue;
          count += renamed.count;
          const saved = await repo.save({ ...doc, content: renamed.text });
          if (saved.id === current.current?.id) select(saved);
        }
      });
      return ok ? count : null;
    },
    /**
     * Replaces every match in the given documents. Each changed document keeps
     * its previous text as a version first. Resolves to the counts, or null.
     */
    replaceEverywhere: async (
      ids: string[],
      pattern: RegExp,
      replacement: string,
      regexp: boolean,
    ) => {
      const totals = { matches: 0, documents: 0 };
      const wanted = new Set(ids);
      const ok = await action(async (repo) => {
        for (const stored of await repo.list()) {
          if (stored.deletedAt !== null || !wanted.has(stored.id)) continue;
          const doc = stored.id === current.current?.id ? current.current : stored;
          const replaced = replaceMatches(doc.content, pattern, replacement, regexp);
          if (replaced.count === 0) continue;
          totals.matches += replaced.count;
          totals.documents += 1;
          const kept = await repo.checkpoint(doc);
          const saved = await repo.save({ ...kept, content: replaced.text });
          if (saved.id === current.current?.id) select(saved);
        }
      });
      return ok ? totals : null;
    },
    /** The library as sync sees it, after saving pending edits. */
    syncDocuments: async (): Promise<SyncDocument[]> => {
      await flush().catch(() => undefined);
      const repo = repository.current;
      if (!repo) throw new Error(messages.theDocumentLibraryIsNotReady);
      return (await repo.list()).map((doc) => ({
        id: doc.id,
        name: doc.name,
        content: doc.content,
        revision: doc.revision,
        deletedAt: doc.deletedAt,
        pristine: doc.revision === 1 && doc.snapshots.length === 0,
        folder: doc.folder,
        sync: doc.sync,
      }));
    },
    /** Applies a sync pass's local changes; waits for a running action rather than dropping them. */
    applySync: async (changes: LocalChange[]) => {
      if (actionLock.current) await idle(250);
      const ok = await action(
        async (repo) => {
          await repo.applySync(changes);
          const open = current.current;
          if (!open) return;
          const fresh = await repo.get(open.id);
          if (fresh && fresh.deletedAt === null) {
            if (fresh.revision !== open.revision) select(fresh);
          } else select((await repo.list()).find((doc) => doc.deletedAt === null) ?? null);
        },
        false,
        true,
      );
      if (!ok) throw new Error(messages.theDocumentLibraryIsNotReady);
    },
    unlinkSync: () =>
      action(async (repo) => {
        await repo.unlinkAll();
      }, true),
    /** Moves documents to the trash; opens another document if the open one went. */
    removeMany: (ids: readonly string[]) =>
      action(async (repo) => {
        for (const id of ids) {
          const doc = id === current.current?.id ? current.current : await repo.get(id);
          if (doc && doc.deletedAt === null) await repo.setDeleted(doc, true);
        }
        if (current.current && ids.includes(current.current.id))
          select((await repo.list()).find((doc) => doc.deletedAt === null) ?? null);
      }),
    remove: () =>
      action(async (repo) => {
        if (!current.current) return;
        await repo.setDeleted(current.current, true);
        select((await repo.list()).find((doc) => doc.deletedAt === null) ?? null);
      }),
    restore: (doc: DocumentRecord) =>
      action(async (repo) => {
        select(await repo.setDeleted(doc, false));
      }),
    checkpoint: () =>
      action(async (repo) => {
        if (current.current) select(await repo.checkpoint(current.current));
      }),
    restoreVersion: (id: string) =>
      action(async (repo) => {
        if (current.current) select(await repo.restoreVersion(current.current, id));
      }),
    reloadRemote: () =>
      action(async (repo) => {
        const doc = current.current && (await repo.get(current.current.id));
        select(doc && doc.deletedAt === null ? doc : null);
      }, true),
    saveCopy: () =>
      action(async (repo) => {
        if (current.current)
          select(
            await repo.create({
              name: messages.conflictFilename(current.current.name.replace(/\.md$/i, '')),
              content: current.current.content,
            }),
          );
      }, true),
    importBackup: (raw: string) =>
      action(async (repo) => {
        const imported = await repo.importBackup(raw);
        const first = imported.find((doc) => doc.deletedAt === null);
        if (first) select(first);
      }),
    exportAll: async () => {
      await flush();
      return repository.current!.list();
    },
  };
}
