// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { editTable, tableEdits, writingExtensions } from './editorExtensions';
import type { CursorInfo } from './editorExtensions';

// jsdom has no layout; CodeMirror's measuring pass expects these to exist.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const views: EditorView[] = [];
function setup(doc: string, cursor: number) {
  const reports: CursorInfo[] = [];
  const ref = { current: null as EditorView | null };
  const view = new EditorView({
    state: EditorState.create({
      doc,
      selection: { anchor: cursor },
      extensions: [
        markdownLanguage,
        writingExtensions({ typewriter: false, onCursor: (info) => reports.push(info), view: ref }),
      ],
    }),
    parent: document.body,
  });
  views.push(view);
  return { view, reports, ref };
}
afterEach(() => views.splice(0).forEach((view) => view.destroy()));

const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |';
const selected = (view: EditorView) =>
  view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to);

describe('table editing', () => {
  it('Tab aligns the table and selects the next cell, adding a row at the end', () => {
    const { view } = setup(TABLE, 2);
    editTable(view, tableEdits.next);
    expect(view.state.doc.toString()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
    expect(selected(view)).toBe('b');
    editTable(view, tableEdits.next);
    expect(selected(view)).toBe('1');
    editTable(view, tableEdits.next);
    editTable(view, tableEdits.next);
    expect(view.state.doc.lines).toBe(4);
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(4);
  });

  it('Enter adds a row, and Enter on an empty last row leaves the table', () => {
    const { view } = setup(`${TABLE}\n\nafter`, TABLE.length);
    editTable(view, tableEdits.enter);
    expect(view.state.doc.line(4).text).toBe('|     |     |');
    editTable(view, tableEdits.enter);
    expect(view.state.doc.toString()).toBe(
      '| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\n\n\nafter',
    );
    expect(view.state.doc.lineAt(view.state.selection.main.head).number).toBe(5);
  });

  it('leaves a blank line after a table at the end of the document', () => {
    const { view } = setup(TABLE, TABLE.length);
    editTable(view, tableEdits.enter);
    editTable(view, tableEdits.enter);
    expect(view.state.doc.toString()).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |\n\n');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('adds and deletes columns and rows', () => {
    const { view } = setup(TABLE, TABLE.length - 3);
    editTable(view, tableEdits.addColumn);
    expect(view.state.doc.line(1).text).toBe('| a   | b   |     |');
    editTable(view, tableEdits.deleteColumn);
    editTable(view, tableEdits.deleteRow);
    expect(view.state.doc.toString()).toBe('| a   | b   |\n| --- | --- |');
  });

  it('does nothing outside a table', () => {
    const { view } = setup('plain | text', 3);
    expect(editTable(view, tableEdits.next)).toBe(false);
  });

  it('reports the selection counts and whether the cursor is in a table', () => {
    const { view, reports, ref } = setup(`hello world\n\n${TABLE}`, 0);
    expect(ref.current).toBe(view);
    expect(reports.at(-1)).toEqual({ selection: null, inTable: false });
    view.dispatch({ selection: { anchor: 0, head: 11 } });
    expect(reports.at(-1)?.selection).toEqual({ words: 2, characters: 10 });
    view.dispatch({ selection: { anchor: 15 } });
    expect(reports.at(-1)).toEqual({ selection: null, inTable: true });
  });
});

describe('rich paste', () => {
  const paste = (view: EditorView, data: Record<string, string>) => {
    const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: (type: string) => data[type] ?? '', files: [] },
    });
    view.contentDOM.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('converts HTML to Markdown, but not inside code blocks', async () => {
    // The first paste may arrive before the converter has loaded.
    const { view } = setup('', 0);
    expect(
      paste(view, { 'text/html': '<h1>Hi</h1><p><b>bold</b></p>', 'text/plain': 'Hi bold' }),
    ).toBe(true);
    await vi.waitFor(() => expect(view.state.doc.toString()).toBe('# Hi\n\n**bold**'));

    const middle = setup('before after', 7).view;
    paste(middle, { 'text/html': '<h2>T</h2><p>x</p>', 'text/plain': 'T x' });
    expect(middle.state.doc.toString()).toBe('before\n\n## T\n\nx\n\nafter');

    const code = setup('```\n\n```', 4).view;
    paste(code, { 'text/html': '<b>x</b>', 'text/plain': 'x' });
    expect(code.state.doc.toString()).toBe('```\nx\n```');

    const plain = setup('', 0).view;
    paste(plain, { 'text/html': '<span>just text</span>', 'text/plain': 'just text' });
    expect(plain.state.doc.toString()).toBe('just text');
  });
});
