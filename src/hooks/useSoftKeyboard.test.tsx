// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useSoftKeyboard } from './useSoftKeyboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Renders the hook; `current` holds its latest result. */
function mountHook(initial: boolean) {
  const result = { current: false };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  function Probe({ on }: { on: boolean }) {
    result.current = useSoftKeyboard(on);
    return null;
  }
  act(() => root.render(<Probe on={initial} />));
  return {
    result,
    rerender: (on: boolean) => act(() => root.render(<Probe on={on} />)),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}
const mounted: { unmount: () => void }[] = [];

class FakeViewport extends EventTarget {
  height = 800;
  resize(height: number) {
    this.height = height;
    this.dispatchEvent(new Event('resize'));
  }
}

describe('useSoftKeyboard', () => {
  let viewport: FakeViewport;
  let field: HTMLTextAreaElement;
  beforeEach(() => {
    viewport = new FakeViewport();
    Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true });
    field = document.body.appendChild(document.createElement('textarea'));
  });
  afterEach(() => {
    mounted.splice(0).forEach((hook) => hook.unmount());
    field.remove();
    Reflect.deleteProperty(window, 'visualViewport');
  });

  it('opens when a text field has focus and the visible area shrinks', () => {
    const hook = mountHook(true);
    mounted.push(hook);
    const { result } = hook;
    expect(result.current).toBe(false);
    field.focus();
    act(() => viewport.resize(450));
    expect(result.current).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('450px');
    act(() => viewport.resize(800));
    expect(result.current).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('');
  });

  it('ignores a shorter viewport without a focused text field, and stays off when disabled', () => {
    const hook = mountHook(true);
    mounted.push(hook);
    const { result, rerender } = hook;
    act(() => viewport.resize(450));
    expect(result.current).toBe(false);
    field.focus();
    act(() => viewport.resize(440));
    expect(result.current).toBe(true);
    rerender(false);
    expect(result.current).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--app-height')).toBe('');
  });
});
