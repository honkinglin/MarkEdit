// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MarkdownPreview } from './MarkdownPreview';
import { getHeadings } from '../lib/headings';

it('reports committed headings with matching anchors and source lines after updates', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  const root = createRoot(host);
  const receive = vi.fn();
  const source = '# **One**\n\n## One\n\n## One\n\n```text\n# Not a heading\n```\n\n> ### Quoted';
  try {
    await act(async () =>
      root.render(<MarkdownPreview value={source} headingPrefix="a-" onHeadings={receive} />),
    );
    expect(receive).toHaveBeenLastCalledWith(getHeadings(source, 'a-'));
    for (const heading of receive.mock.lastCall![0]) {
      expect(host.querySelector(`[id="${heading.id}"]`)?.getAttribute('data-source-line')).toBe(
        String(heading.line),
      );
    }
    await act(async () =>
      root.render(<MarkdownPreview value="# 新文档" headingPrefix="b-" onHeadings={receive} />),
    );
    expect(receive).toHaveBeenLastCalledWith(getHeadings('# 新文档', 'b-'));
    await act(async () =>
      root.render(<MarkdownPreview value="No headings" headingPrefix="b-" onHeadings={receive} />),
    );
    expect(receive).toHaveBeenLastCalledWith([]);
  } finally {
    await act(async () => root.unmount());
  }
});

it('does not loop when an inline heading callback updates parent state', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const root = createRoot(document.createElement('div'));
  const notify = vi.fn();
  function Parent({ value }: { value: string }) {
    const [, setOutline] = useState<unknown>(null);
    return (
      <MarkdownPreview
        value={value}
        onHeadings={(headings) => {
          notify(headings);
          setOutline(headings);
        }}
      />
    );
  }
  try {
    await act(async () => root.render(<Parent value="# First" />));
    expect(notify).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<Parent value="# Second" />));
    expect(notify).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
  }
});

it('updates only the edited part of a long document, and shifts the lines below it', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  const root = createRoot(host);
  const receive = vi.fn();
  const section = (index: number) =>
    `## Part ${index}\n\n${'Some words. '.repeat(40)}\n\n- one\n- two\n\n`;
  const sections = Array.from({ length: 30 }, (_, index) => section(index));
  const show = async (value: string) => {
    await act(async () =>
      root.render(<MarkdownPreview value={value} headingPrefix="" onHeadings={receive} />),
    );
    expect(receive).toHaveBeenLastCalledWith(getHeadings(value));
  };
  try {
    await show(sections.join(''));
    const before = [...host.querySelectorAll('h2')];
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(host, { attributes: true, childList: true, subtree: true });

    sections[3] = sections[3].replace('- one', '- first');
    await show(sections.join(''));
    observer.takeRecords().forEach((record) => changes.push(record));
    expect(host.querySelectorAll('li')[6].textContent).toBe('first');
    expect(changes).toHaveLength(0);

    // A new section keeps the elements around it, with their new lines.
    sections.splice(4, 0, '## Added\n\nText\n\n');
    await show(sections.join(''));
    const after = [...host.querySelectorAll('h2')];
    expect(after[4].textContent).toBe('Added');
    const kept = after.filter((_, index) => index !== 4);
    expect(kept).toHaveLength(before.length);
    expect(kept.every((node, index) => node === before[index])).toBe(true);

    // A repeated heading renumbers the later one.
    sections.unshift('## Part 5\n\n');
    await show(sections.join(''));
    expect(host.querySelectorAll('[id="heading-part-5-1"]')).toHaveLength(1);
    observer.disconnect();
  } finally {
    await act(async () => root.unmount());
  }
});

it('renumbers footnotes in every part of a long document', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  const root = createRoot(host);
  const body = Array.from(
    { length: 20 },
    (_, index) =>
      `## Part ${index}\n\nText[^n${index}] ${'words '.repeat(80)}\n\n[^n${index}]: Note ${index}\n\n`,
  ).join('');
  const links = () =>
    [...host.querySelectorAll('[data-footnote-ref]')].map((link) => [
      link.textContent,
      host.querySelector(`[id="${link.getAttribute('href')!.slice(1)}"] p`)?.firstChild
        ?.textContent,
    ]);
  try {
    await act(async () => root.render(<MarkdownPreview value={body} />));
    expect(links()).toHaveLength(20);
    expect(links()[19]).toEqual(['20', 'Note 19 ']);
    await act(async () =>
      root.render(<MarkdownPreview value={`First[^new]\n\n[^new]: New\n\n${body}`} />),
    );
    expect(links()[0]).toEqual(['1', 'New ']);
    expect(links()[20]).toEqual(['21', 'Note 19 ']);
    // The note's line in the source follows the two parts above it.
    expect(
      host.querySelector('.footnotes li:nth-child(2) p')?.getAttribute('data-source-line'),
    ).toBe('9');
  } finally {
    await act(async () => root.unmount());
  }
});

it('reports the line and wanted state of a ticked task, only when asked to', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const toggle = vi.fn();
  const value = '---\ntitle: x\n---\n\n- [ ] one\n  - [x] two\n\n    more';
  const boxes = () => [...host.querySelectorAll<HTMLInputElement>('input')];
  try {
    await act(async () => root.render(<MarkdownPreview value={value} />));
    expect(boxes().map((box) => box.disabled)).toEqual([true, true]);
    await act(async () =>
      root.render(<MarkdownPreview value={value} onToggleTask={(...task) => toggle(...task)} />),
    );
    await act(async () => boxes()[0].click());
    await act(async () => boxes()[1].click());
    expect(toggle.mock.calls).toEqual([
      [5, true],
      [6, false],
    ]);
    // The value did not change, so neither did the boxes.
    expect(boxes().map((box) => box.checked)).toEqual([false, true]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
