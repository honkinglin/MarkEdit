import { useDeferredValue, useEffect, useState } from 'react';

// Parsing is synchronous; deferral alone cannot interrupt one large Markdown parse.
// Coalesce long-document changes, while document switches never show another document's text.
export function usePreviewValue(value: string, documentId?: string) {
  const [snapshot, setSnapshot] = useState({ value, documentId });
  const large = value.length > 30_000;
  useEffect(() => {
    if (!large) return;
    // An edit renders only the part it touches; what still grows with the document is
    // small. Wait for a slightly longer pause: about 120 ms at 100 KB, 400 ms at 1 MB.
    const delay = Math.min(500, Math.max(120, value.length / 2500));
    const timer = setTimeout(() => setSnapshot({ value, documentId }), delay);
    return () => clearTimeout(timer);
  }, [value, documentId, large]);
  return useDeferredValue(large && snapshot.documentId === documentId ? snapshot.value : value);
}
