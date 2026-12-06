import { useEffect, useRef } from 'react';
import type { DocumentRecord } from '../lib/documents';

const ROUTE = /^#\/doc\/([A-Za-z0-9-]{1,64})$/;
export const documentHash = (id: string) => `#/doc/${id}`;
/** The document id in the address bar, if the fragment is a document route. */
export function routeDocumentId(hash = window.location.hash) {
  return hash.match(ROUTE)?.[1] ?? null;
}

/**
 * Keeps `#/doc/<id>` in step with the open document so refresh, bookmarks, and
 * Back/Forward land on the same document. Switching documents adds a history
 * entry; anything else (first load, repairs) replaces the current one.
 */
export function useDocumentRoute({
  active,
  documents,
  ready,
  paused,
  defaultTitle,
  onNavigate,
  onMissing,
}: {
  active: DocumentRecord | null;
  documents: DocumentRecord[];
  ready: boolean;
  /** True while another view (a share link) owns the fragment. */
  paused: boolean;
  defaultTitle: string;
  onNavigate: (id: string) => Promise<boolean>;
  onMissing: () => void;
}) {
  const initialized = useRef(false);
  const latest = useRef({ active, documents, onNavigate, onMissing, paused });
  latest.current = { active, documents, onNavigate, onMissing, paused };
  const activeId = active?.id ?? null;

  useEffect(() => {
    if (!ready || paused) return;
    const routed = routeDocumentId();
    const first = !initialized.current;
    initialized.current = true;
    // The address bar named a document that is gone or in the trash.
    if (first && routed && routed !== activeId) latest.current.onMissing();
    const base = window.location.pathname + window.location.search;
    if (!activeId) {
      if (routed) history.replaceState(null, '', base);
      return;
    }
    if (routed === activeId) return;
    // Another document in the address bar means the user moved on: keep Back working.
    if (!first && routed) history.pushState(null, '', base + documentHash(activeId));
    else history.replaceState(null, '', base + documentHash(activeId));
  }, [activeId, ready, paused]);

  useEffect(() => {
    // Back/Forward fires popstate and hashchange together: follow each target once.
    let target: string | null = null;
    const follow = () => {
      const { active, documents, onNavigate, onMissing, paused } = latest.current;
      if (paused) return;
      const id = routeDocumentId();
      if (!id || id === active?.id || id === target) return;
      const repair = () =>
        active &&
        history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search + documentHash(active.id),
        );
      if (!documents.some((doc) => doc.id === id && doc.deletedAt === null)) {
        repair();
        onMissing();
        return;
      }
      target = id;
      void onNavigate(id).then((switched) => {
        target = null;
        // Repair only if the address bar still points at the target we failed to open.
        if (!switched && routeDocumentId() === id) repair();
      });
    };
    window.addEventListener('popstate', follow);
    window.addEventListener('hashchange', follow);
    return () => {
      window.removeEventListener('popstate', follow);
      window.removeEventListener('hashchange', follow);
    };
  }, []);

  useEffect(() => {
    document.title = active ? `${active.name || 'Untitled.md'} · MarkEdit` : defaultTitle;
  }, [active, defaultTitle]);
}
