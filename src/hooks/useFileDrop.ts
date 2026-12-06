import { useEffect, useRef, useState } from 'react';
import { MARKDOWN_FILE } from '../lib/localFiles';
import type { FileEntry } from './useLocalFiles';

type HandleItem = DataTransferItem & {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
};

const carriesFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');
/** During a drag only MIME types are visible; images are left to the editor. */
const onlyImages = (event: DragEvent) => {
  const items = Array.from(event.dataTransfer?.items ?? []).filter((item) => item.kind === 'file');
  return items.length > 0 && items.every((item) => item.type.startsWith('image/'));
};

/**
 * Opens Markdown files dropped anywhere on the page. Image drops on the editor
 * still reach CodeMirror, which stores them as local images. Elsewhere, file
 * drops are swallowed so the browser does not navigate away to the file.
 */
export function useFileDrop(onFiles: (entries: FileEntry[]) => void, enabled = true) {
  const [dragging, setDragging] = useState(false);
  const callback = useRef(onFiles);
  callback.current = onFiles;

  useEffect(() => {
    if (!enabled) return;
    let depth = 0;
    const reset = () => {
      depth = 0;
      setDragging(false);
    };
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth += 1;
      if (!onlyImages(event)) setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      const inEditor = (event.target as Element | null)?.closest?.('.cm-editor');
      if (inEditor && onlyImages(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event) || !event.dataTransfer) return;
      reset();
      const files = Array.from(event.dataTransfer.files);
      const markdown = files.filter((file) => MARKDOWN_FILE.test(file.name));
      if (markdown.length === 0) {
        // Images dropped on the editor are handled there; anything else is ignored.
        const inEditor = (event.target as Element | null)?.closest?.('.cm-editor');
        if (!inEditor) event.preventDefault();
        if (!inEditor && files.length) callback.current(files.map((file) => ({ file })));
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // Handles must be requested while the drop event is being dispatched.
      const items = Array.from(event.dataTransfer.items).filter((item) => item.kind === 'file');
      const handles = items.map(
        (item) =>
          (item as HandleItem).getAsFileSystemHandle?.().catch(() => null) ?? Promise.resolve(null),
      );
      void Promise.all(handles).then((resolved) => {
        const fileHandles = resolved.filter(
          (handle): handle is FileSystemFileHandle => handle?.kind === 'file',
        );
        // Pass every file along so unsupported ones are reported as skipped.
        callback.current(
          files.map((file) => ({
            file,
            handle: MARKDOWN_FILE.test(file.name)
              ? (fileHandles.find((handle) => handle.name === file.name) ?? null)
              : null,
          })),
        );
      });
    };
    window.addEventListener('dragenter', enter, true);
    window.addEventListener('dragleave', leave, true);
    window.addEventListener('dragover', over, true);
    window.addEventListener('drop', drop, true);
    window.addEventListener('dragend', reset, true);
    return () => {
      window.removeEventListener('dragenter', enter, true);
      window.removeEventListener('dragleave', leave, true);
      window.removeEventListener('dragover', over, true);
      window.removeEventListener('drop', drop, true);
      window.removeEventListener('dragend', reset, true);
    };
  }, [enabled]);

  return dragging;
}
