import { useDeferredValue, useEffect, useState } from 'react';

// Parsing is synchronous; deferral alone cannot interrupt one large Markdown parse.
// Coalesce long-document changes, while document switches never show another document's text.
export function usePreviewValue(value: string, documentId?: string) {
  const [snapshot, setSnapshot] = useState({ value, documentId });
  const large = value.length > 30_000;
  useEffect(() => {
    if (!large) return;
    // Wait for a longer pause as documents grow: about 180 ms at 100 KB, 1.2 s at 1 MB.
    const delay = Math.min(1500, Math.max(180, value.length / 850));
    const timer = setTimeout(() => setSnapshot({ value, documentId }), delay);
    return () => clearTimeout(timer);
  }, [value, documentId, large]);
  return useDeferredValue(large && snapshot.documentId === documentId ? snapshot.value : value);
}
