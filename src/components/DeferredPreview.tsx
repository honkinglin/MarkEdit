import { useEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import { messages } from '../i18n';

/**
 * Markdown rendering is the largest part of the app the editor can start without,
 * so it is a separate file. It is requested as soon as the app starts.
 */
const load = () => import('./MarkdownPreview');
let loaded: Awaited<ReturnType<typeof load>> | null = null;
let pending: ReturnType<typeof load> | null = null;
function request() {
  pending ??= load().then(
    (module) => (loaded = module),
    (error: unknown) => {
      // The next attempt starts over.
      pending = null;
      throw error;
    },
  );
  return pending;
}
void request().catch(() => undefined);

type Props = ComponentProps<Awaited<ReturnType<typeof load>>['MarkdownPreview']>;

/** The preview, or a retry button if its code could not load; the editor works either way. */
export function DeferredPreview(props: Props) {
  const [Preview, setPreview] = useState(() => loaded?.MarkdownPreview ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (Preview) return;
    let current = true;
    setFailed(false);
    request().then(
      (module) => current && setPreview(() => module.MarkdownPreview),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [Preview, attempt]);
  // This element stays when the preview arrives, so scroll sync sees it change size.
  return (
    <div>
      {Preview ? (
        <Preview {...props} />
      ) : (
        failed && (
          <div className="preview-failed" role="status">
            <p>{messages.previewLoadFailed}</p>
            <button
              type="button"
              className="text-button"
              onClick={() => setAttempt((count) => count + 1)}
            >
              {messages.retryPreview}
            </button>
          </div>
        )
      )}
    </div>
  );
}
