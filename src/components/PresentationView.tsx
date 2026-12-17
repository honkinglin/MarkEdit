import { messages } from '../i18n';
import type { Locale } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from 'lucide-react';
import { MarkdownPreview } from './MarkdownPreview';
import { splitSlides } from '../lib/slides';

const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'n']);
const PREVIOUS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'p']);

/** Shows a document as slides, one screen at a time. Loaded on first use. */
export function PresentationView({
  open,
  markdown,
  title,
  locale,
  resolveImage,
  onClose,
}: {
  open: boolean;
  markdown: string;
  title: string;
  locale: Locale;
  resolveImage?: (src: string) => string | undefined | Promise<string | undefined>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const slides = useMemo(() => splitSlides(markdown), [markdown]);
  const [index, setIndex] = useState(0);
  const [full, setFull] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const last = slides.length - 1;
  const current = Math.min(index, last);
  const go = (next: number) => setIndex(Math.max(0, Math.min(last, next)));

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!open) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      node.close();
      return;
    }
    setIndex(0);
    node.showModal();
    node.focus();
  }, [open]);

  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  // On the window: a button that becomes disabled (the last slide's Next) drops focus out of the dialog.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    const control = (event.target as HTMLElement).closest?.('button, a, input, textarea');
    if (control && (event.key === ' ' || event.key === 'Enter')) return;
    if (NEXT.has(event.key) || (event.key === 'Enter' && !control)) go(current + 1);
    else if (PREVIOUS.has(event.key) || event.key === 'Backspace') go(current - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(last);
    else if (event.key === 'f') toggleFullscreen();
    else return;
    event.preventDefault();
  };
  useEffect(() => {
    if (!open) return;
    const listen = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [open]);

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void dialog.current?.requestFullscreen().catch(() => undefined);
  }

  return (
    <dialog
      ref={dialog}
      className="presentation"
      aria-label={messages.presentationOf(title)}
      tabIndex={-1}
      onCancel={(event) => {
        // The first Escape in full screen only leaves full screen.
        if (document.fullscreenElement) event.preventDefault();
        else onClose();
      }}
    >
      <section
        className="slide"
        aria-roledescription={messages.slide}
        aria-label={messages.slideOf(current + 1, slides.length)}
        onPointerDown={(event) => {
          swipe.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start || event.pointerType === 'mouse') return;
          const dx = event.clientX - start.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(event.clientY - start.y))
            go(current + (dx < 0 ? 1 : -1));
        }}
      >
        {open && (
          <MarkdownPreview
            key={current}
            value={slides[current]}
            locale={locale}
            resolveImage={resolveImage}
          />
        )}
      </section>
      <div className="presentation-bar">
        <button
          aria-label={messages.previousSlide}
          disabled={current === 0}
          onClick={() => go(current - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <span className="presentation-count" aria-live="polite">
          {messages.slideOf(current + 1, slides.length)}
        </span>
        <button
          aria-label={messages.nextSlide}
          disabled={current === last}
          onClick={() => go(current + 1)}
        >
          <ChevronRight size={18} />
        </button>
        {document.fullscreenEnabled && (
          <button
            aria-label={full ? messages.exitFullScreen : messages.fullScreen}
            onClick={toggleFullscreen}
          >
            {full ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        )}
        <button aria-label={messages.endPresentation} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div
        className="presentation-progress"
        style={{ width: `${((current + 1) / slides.length) * 100}%` }}
        aria-hidden="true"
      />
    </dialog>
  );
}
