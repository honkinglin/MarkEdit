import { useEffect, useState } from 'react';

const isTextField = (element: Element | null) =>
  !!element &&
  ((element instanceof HTMLElement && element.isContentEditable) ||
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement &&
      !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(element.type)));

/**
 * Tracks the on-screen keyboard on phones and keeps the app inside the visible area.
 * Chrome for Android resizes the page itself (`interactive-widget=resizes-content`);
 * Safari only shrinks the visual viewport, so the app height follows it there.
 * Returns whether the keyboard is open.
 */
export function useSoftKeyboard(enabled: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    if (!enabled || !viewport) return;
    // The tallest visible height seen at this width; a keyboard makes it clearly shorter.
    let width = window.innerWidth;
    let full = viewport.height;
    const update = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        full = viewport.height;
      }
      full = Math.max(full, viewport.height);
      const keyboard = isTextField(document.activeElement) && viewport.height < full - 120;
      setOpen(keyboard);
      if (keyboard) {
        root.style.setProperty('--app-height', `${Math.round(viewport.height)}px`);
        // Safari scrolls the page to reveal the caret; the app already fits, so undo it.
        if (window.scrollY !== 0) window.scrollTo(0, 0);
      } else root.style.removeProperty('--app-height');
    };
    // Focus moves before the keyboard animates; resize events follow.
    const later = () => requestAnimationFrame(update);
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
      root.style.removeProperty('--app-height');
      setOpen(false);
    };
  }, [enabled]);
  return open;
}
