import { messages } from '../i18n';
import type { RefObject } from 'react';

export const MIN_RATIO = 30;
export const MAX_RATIO = 70;
const clamp = (value: number) => Math.round(Math.max(MIN_RATIO, Math.min(MAX_RATIO, value)));

/** Draggable, keyboard-operable divider between the editor and the preview. */
export function PaneSplitter({
  container,
  ratio,
  onChange,
}: {
  container: RefObject<HTMLElement | null>;
  ratio: number;
  onChange: (ratio: number) => void;
}) {
  return (
    <div
      className="pane-splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={messages.resizePanes}
      aria-valuemin={MIN_RATIO}
      aria-valuemax={MAX_RATIO}
      aria-valuenow={ratio}
      title={messages.resizePanesHint}
      tabIndex={0}
      onDoubleClick={() => onChange(50)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 10 : 2;
        const next =
          event.key === 'ArrowLeft'
            ? ratio - step
            : event.key === 'ArrowRight'
              ? ratio + step
              : event.key === 'Home'
                ? MIN_RATIO
                : event.key === 'End'
                  ? MAX_RATIO
                  : null;
        if (next === null) return;
        event.preventDefault();
        onChange(clamp(next));
      }}
      onPointerDown={(event) => {
        const bounds = container.current?.getBoundingClientRect();
        if (!bounds || event.button !== 0) return;
        event.preventDefault();
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        document.body.classList.add('resizing');
        const move = (moveEvent: PointerEvent) =>
          onChange(clamp(((moveEvent.clientX - bounds.left) / bounds.width) * 100));
        const stop = () => {
          document.body.classList.remove('resizing');
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', stop);
          handle.removeEventListener('pointercancel', stop);
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', stop);
        handle.addEventListener('pointercancel', stop);
      }}
    />
  );
}
