import { useEffect, useRef } from 'react';
import type { DocumentRecord } from '../lib/documents';

const ROUTE = /^#\/doc\/([A-Za-z0-9-]{1,64})(?:\/(.+))?$/;
export const documentHash = (id: string) => `#/doc/${id}`;
/** The document id in the address bar, if the fragment is a document route. */
export function routeDocumentId(hash = window.location.hash) {
  return hash.match(ROUTE)?.[1] ?? null;
}
/** The heading after the document id, as in `#/doc/<id>/Next%20steps`. */
export function routeHeading(hash = window.location.hash) {
  try {
    return decodeURIComponent(hash.match(ROUTE)?.[2] ?? '') || null;
  } catch {
    return null;
  }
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
  onHeading,
  onMissing,
}: {
  active: DocumentRecord | null;
  documents: DocumentRecord[];
  ready: boolean;
  /** True while another view (a share link) owns the fragment. */
  paused: boolean;
  defaultTitle: string;
  /** `wanted` turns false once the address has moved on to another document. */
  onNavigate: (id: string, wanted: () => boolean) => Promise<boolean>;
  /** The address names a heading of the open document. */
  onHeading: (id: string, heading: string) => void;
  onMissing: () => void;
}) {
  const initialized = useRef(false);
  /** The document Back, Forward, or a link is opening. */
  const target = useRef<string | null>(null);
  const latest = useRef({ active, documents, onNavigate, onHeading, onMissing, paused });
  latest.current = { active, documents, onNavigate, onHeading, onMissing, paused };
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
    if (routed === activeId) {
      const heading = first && routeHeading();
      if (heading) latest.current.onHeading(activeId, heading);
      return;
    }
    // An overtaken switch just finished; the document in the address comes next.
    if (routed && routed === target.current) return;
    // Another document in the address bar means the user moved on: keep Back working.
    if (!first && routed) history.pushState(null, '', base + documentHash(activeId));
    else history.replaceState(null, '', base + documentHash(activeId));
  }, [activeId, ready, paused]);

  useEffect(() => {
    // Back/Forward fires popstate and hashchange together: follow each target once.
    const follow = () => {
      const { active, documents, onNavigate, onHeading, onMissing, paused } = latest.current;
      if (paused) return;
      const id = routeDocumentId();
      if (!id || id === target.current) return;
      const heading = routeHeading();
      // While another document is opening, going back to this one is a switch too.
      if (id === active?.id && target.current === null) {
        if (heading) onHeading(id, heading);
        return;
      }
      const repair = () => {
        const open = latest.current.active;
        if (!open) return;
        history.replaceState(
          null,
          '',
          window.location.pathname + window.location.search + documentHash(open.id),
        );
      };
      if (!documents.some((doc) => doc.id === id && doc.deletedAt === null)) {
        repair();
        onMissing();
        return;
      }
      target.current = id;
      const wanted = () => target.current === id;
      void onNavigate(id, wanted).then((switched) => {
        // Overtaken: the later switch takes care of the address.
        if (!wanted()) return;
        target.current = null;
        // Repair only if the address bar still points at the target we failed to open.
        if (!switched && routeDocumentId() === id) repair();
        if (switched && heading) onHeading(id, heading);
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
