import { messages } from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import {
  MARKDOWN_FILE,
  MAX_MARKDOWN_BYTES,
  contentHash,
  ensureWritable,
  findLink,
  getLink,
  pickMarkdownFiles,
  pickSaveFile,
  removeLink,
  saveLink,
  supportsFileAccess,
  writeTextFile,
} from '../lib/localFiles';
import type { LinkedFile } from '../lib/localFiles';
import type { DocumentInput, DocumentRecord } from '../lib/documents';

export interface FileEntry {
  file: File;
  /** Present when the browser can write the file back (picker or Chromium drag and drop). */
  handle?: FileSystemFileHandle | null;
}

interface Workspace {
  active: DocumentRecord | null;
  peek: () => DocumentRecord | null;
  createMany: (inputs: DocumentInput[]) => Promise<DocumentRecord[] | null>;
  switchDocument: (id: string) => Promise<boolean>;
  checkpoint: () => Promise<boolean>;
  edit: (patch: Partial<DocumentInput>) => void;
  setError: (message: string) => void;
}

export function useLocalFiles(workspace: Workspace, notify: (text: string) => void) {
  const { active, setError } = workspace;
  const activeId = active?.id ?? null;
  const [link, setLink] = useState<LinkedFile | null>(null);
  const supported = supportsFileAccess();

  useEffect(() => {
    if (!supported || !activeId) {
      setLink(null);
      return;
    }
    let current = true;
    void getLink(activeId)
      .then((found) => current && setLink(found ?? null))
      .catch(() => current && setLink(null));
    return () => {
      current = false;
    };
  }, [activeId, supported]);

  /** Opens files as documents. A file that is already linked reopens its document. */
  const openEntries = useCallback(
    async (entries: FileEntry[]) => {
      const valid = entries.filter(
        ({ file }) => MARKDOWN_FILE.test(file.name) && file.size <= MAX_MARKDOWN_BYTES,
      );
      const skipped = entries.length - valid.length;
      if (valid.length === 0) {
        if (entries.length === 1)
          setError(
            MARKDOWN_FILE.test(entries[0].file.name)
              ? messages.markdownFilesMustBe1MBOr
              : messages.chooseAMarkdownOrTextFile,
          );
        else if (skipped) setError(messages.skippedFiles(skipped));
        return;
      }
      try {
        const fresh: { entry: FileEntry; content: string }[] = [];
        let reopened: { link: LinkedFile; content: string } | null = null;
        for (const entry of valid) {
          const content = await entry.file.text();
          const existing = entry.handle && (await findLink(entry.handle).catch(() => undefined));
          if (existing && !reopened) reopened = { link: existing, content };
          else if (!existing) fresh.push({ entry, content });
        }
        if (fresh.length) {
          const created = await workspace.createMany(
            fresh.map(({ entry, content }) => ({ name: entry.file.name, content })),
          );
          if (!created) return;
          await Promise.all(
            created.map((doc, index) => {
              const { entry, content } = fresh[index];
              return entry.handle
                ? saveLink({
                    id: doc.id,
                    handle: entry.handle,
                    name: entry.file.name,
                    syncedHash: contentHash(content),
                  })
                : undefined;
            }),
          );
          if (created[0]) setLink((await getLink(created[0].id)) ?? null);
        } else if (reopened) {
          const { link: existing, content } = reopened;
          if (!(await workspace.switchDocument(existing.id))) return;
          const opened = workspace.peek();
          const current = opened?.id === existing.id ? opened : null;
          // The file changed on disk: keep the browser copy in history, then load the file.
          if (current?.content !== undefined && current.content !== content) {
            await workspace.checkpoint();
            workspace.edit({ content });
            notify(messages.reloadedFromFile(existing.name));
          }
          const updated = { ...existing, syncedHash: contentHash(content) };
          await saveLink(updated);
          setLink(updated);
        }
        if (skipped) setError(messages.skippedFiles(skipped));
        else if (fresh.length) notify(messages.openedFiles(fresh.length));
      } catch {
        setError(messages.fileReadFailed);
      }
    },
    [workspace, notify, setError],
  );

  /** Shows the file picker. Returns false when the browser has no file access API. */
  const openWithPicker = useCallback(async () => {
    if (!supported) return false;
    try {
      const handles = await pickMarkdownFiles();
      if (handles.length)
        await openEntries(
          await Promise.all(
            handles.map(async (handle) => ({ file: await handle.getFile(), handle })),
          ),
        );
    } catch {
      setError(messages.fileReadFailed);
    }
    return true;
  }, [supported, openEntries, setError]);

  /** Writes the linked file after a save. Resolves to whether a file was written. */
  const writeLinked = useCallback(
    async (doc: DocumentRecord) => {
      const current = link?.id === doc.id ? link : null;
      if (!current) return false;
      try {
        if (!(await ensureWritable(current.handle))) {
          setError(messages.fileWriteDenied(current.name));
          return false;
        }
        await writeTextFile(current.handle, doc.content);
        const updated = { ...current, syncedHash: contentHash(doc.content) };
        await saveLink(updated);
        setLink(updated);
        return true;
      } catch {
        setError(messages.fileWriteFailed(current.name));
        return false;
      }
    },
    [link, setError],
  );

  /** Picks a new file, writes the document there, and links them. */
  const saveAs = useCallback(
    async (doc: DocumentRecord, suggestedName: string) => {
      try {
        const handle = await pickSaveFile(suggestedName);
        if (!handle) return;
        await writeTextFile(handle, doc.content);
        const created: LinkedFile = {
          id: doc.id,
          handle,
          name: handle.name,
          syncedHash: contentHash(doc.content),
        };
        await saveLink(created);
        setLink(created);
        notify(messages.savedToFile(handle.name));
      } catch {
        setError(messages.fileWriteFailed(suggestedName));
      }
    },
    [notify, setError],
  );

  const unlink = useCallback(async () => {
    if (!link) return;
    await removeLink(link.id).catch(() => undefined);
    notify(messages.fileUnlinked(link.name));
    setLink(null);
  }, [link, notify]);

  const linked = link && link.id === activeId ? link : null;
  return {
    supported,
    linked,
    /** False when the document has edits the linked file does not have yet. */
    inSync: !linked || !active || linked.syncedHash === contentHash(active.content),
    openEntries,
    openWithPicker,
    writeLinked,
    saveAs,
    unlink,
  };
}
