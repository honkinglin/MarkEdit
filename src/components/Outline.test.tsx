// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Outline } from './Outline';

it('moves a dropped section even when the drop arrives before the drag has rendered', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const onMove = vi.fn(async () => 0);
  const headings = ['One', 'Two', 'Three'].map((text, index) => ({
    id: text,
    text,
    depth: 1,
    line: index + 1,
    slug: text,
  }));
  const fire = (target: Element, type: string) =>
    target.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientY: -1 }), {
        dataTransfer: { setData: () => undefined },
      }),
    );
  try {
    await act(async () =>
      root.render(
        <Outline headings={headings} activeId={null} onJump={() => undefined} onMove={onMove} />,
      ),
    );
    const buttons = host.querySelectorAll('.outline-jump');
    await act(async () => {
      fire(buttons[2], 'dragstart');
      fire(buttons[0], 'dragover');
      fire(buttons[0], 'drop');
      fire(buttons[2], 'dragend');
    });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(2, 0);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
