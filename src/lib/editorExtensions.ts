import type { CompletionContext } from '@codemirror/autocomplete';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, keymap } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { hasRichStructure, loadConverter, loadedConverter } from './richText';
import { emptyRow, findTable, formatTable, parseTable, cellAt, type Table } from './tables';
import { countText, type TextCounts } from './writingStats';
import { documentLinkCompletions, type Linkable } from './docLinks';

/**
 * The slash menu's commands load the first time `/` is typed at the start of a
 * line, keeping them out of the initial bundle.
 */
let slashModule: Promise<typeof import('./slashCommands')> | null = null;
function slashCompletions(context: CompletionContext) {
  if (!context.matchBefore(/^\s*\/[^\s/]*$/)) return null;
  slashModule ??= import('./slashCommands');
  return slashModule.then((module) => module.slashCompletions(context));
}

/* ---------- Tables ---------- */

interface Position {
  row: number;
  column: number;
}
type TableEdit = (table: Table, at: Position) => { table: Table; at: Position | 'after' } | null;

function tableAt(state: EditorState) {
  const { main } = state.selection;
  const cursor = state.doc.lineAt(main.head);
  // Only look a bounded distance around the cursor; tables are rarely huge.
  const first = Math.max(1, cursor.number - 500);
  const last = Math.min(state.doc.lines, cursor.number + 500);
  const lines: string[] = [];
  for (let number = first; number <= last; number += 1) lines.push(state.doc.line(number).text);
  const found = findTable(lines, cursor.number - first);
  if (!found) return null;
  const start = state.doc.line(found.start + first);
  const end = state.doc.line(found.end + first);
  const offset = cursor.number - first - found.start;
  const row = offset <= 1 ? 0 : offset - 1;
  const column = cellAt(cursor.text, main.head - cursor.from);
  const tableLines = lines.slice(found.start, found.end + 1);
  return {
    from: start.from,
    to: end.to,
    table: parseTable(tableLines),
    indent: /^\s*/.exec(tableLines[0])?.[0] ?? '',
    at: { row, column },
  };
}

/** Applies an edit to the table under the cursor, reformats it, and moves the cursor. */
export function editTable(view: EditorView, edit: TableEdit) {
  if (view.state.readOnly) return false;
  const found = tableAt(view.state);
  if (!found) return false;
  const column = Math.min(found.at.column, found.table.align.length - 1);
  const result = edit(found.table, { row: found.at.row, column });
  if (!result) return true;
  const formatted = formatTable(result.table, found.indent);
  let selection: { anchor: number; head?: number };
  let insert = formatted.text;
  if (result.at === 'after') {
    // A blank line ends the table; another keeps new text apart from what follows.
    insert += '\n\n';
    const hasNext = view.state.doc.length > found.to;
    if (hasNext && view.state.doc.lineAt(found.to + 1).text.trim() !== '') insert += '\n';
    selection = { anchor: found.from + formatted.text.length + 2 };
  } else {
    const row = Math.max(0, Math.min(result.at.row, formatted.cells.length - 1));
    const cells = formatted.cells[row];
    const [from, to] = cells[Math.max(0, Math.min(result.at.column, cells.length - 1))];
    selection = { anchor: found.from + from, head: found.from + to };
  }
  view.dispatch({
    changes: { from: found.from, to: found.to, insert },
    selection,
    scrollIntoView: true,
    userEvent: 'input',
  });
  return true;
}

const width = (table: Table) => table.align.length;
const withRows = (table: Table, rows: string[][]): Table => ({ ...table, rows });

export const tableEdits = {
  format: ((table, at) => ({ table, at })) satisfies TableEdit,
  next: ((table, { row, column }) => {
    if (column + 1 < width(table)) return { table, at: { row, column: column + 1 } };
    if (row + 1 < table.rows.length) return { table, at: { row: row + 1, column: 0 } };
    return {
      table: withRows(table, [...table.rows, emptyRow(width(table))]),
      at: { row: row + 1, column: 0 },
    };
  }) satisfies TableEdit,
  previous: ((table, { row, column }) => {
    if (column > 0) return { table, at: { row, column: column - 1 } };
    if (row > 0) return { table, at: { row: row - 1, column: width(table) - 1 } };
    return { table, at: { row, column } };
  }) satisfies TableEdit,
  /** Enter: a new row below, or leave the table from an empty last row. */
  enter: ((table, { row }) => {
    const empty = row > 0 && table.rows[row].every((cell) => cell === '');
    if (empty && row === table.rows.length - 1)
      return { table: withRows(table, table.rows.slice(0, -1)), at: 'after' as const };
    const rows = [...table.rows];
    rows.splice(row + 1, 0, emptyRow(width(table)));
    return { table: withRows(table, rows), at: { row: row + 1, column: 0 } };
  }) satisfies TableEdit,
  addRow: ((table, { row }) => {
    const rows = [...table.rows];
    rows.splice(row + 1, 0, emptyRow(width(table)));
    return { table: withRows(table, rows), at: { row: row + 1, column: 0 } };
  }) satisfies TableEdit,
  addColumn: ((table, { row, column }) => ({
    table: {
      rows: table.rows.map((cells) => [
        ...cells.slice(0, column + 1),
        '',
        ...cells.slice(column + 1),
      ]),
      align: [...table.align.slice(0, column + 1), null, ...table.align.slice(column + 1)],
    },
    at: { row, column: column + 1 },
  })) satisfies TableEdit,
  deleteRow: ((table, { row, column }) => {
    // The header cannot be removed; a table with only a header keeps one empty row.
    if (row === 0) return null;
    const rows = table.rows.filter((_, index) => index !== row);
    return { table: withRows(table, rows), at: { row: Math.min(row, rows.length - 1), column } };
  }) satisfies TableEdit,
  deleteColumn: ((table, { row, column }) => {
    if (width(table) <= 1) return null;
    return {
      table: {
        rows: table.rows.map((cells) => cells.filter((_, index) => index !== column)),
        align: table.align.filter((_, index) => index !== column),
      },
      at: { row, column: Math.min(column, width(table) - 2) },
    };
  }) satisfies TableEdit,
};

const tableKeymap = Prec.highest(
  keymap.of([
    { key: 'Tab', run: (view) => editTable(view, tableEdits.next) },
    { key: 'Shift-Tab', run: (view) => editTable(view, tableEdits.previous) },
    {
      key: 'Enter',
      run: (view) => view.state.selection.main.empty && editTable(view, tableEdits.enter),
    },
  ]),
);

/* ---------- Pasting rich text ---------- */

function inCode(state: EditorState, position: number) {
  for (let node = syntaxTree(state).resolveInner(position, -1); node; node = node.parent!) {
    if (/^(FencedCode|CodeBlock|InlineCode|CodeText|HTMLBlock)$/.test(node.name)) return true;
    if (!node.parent) break;
  }
  return false;
}

/** Inserts pasted Markdown; blocks start on their own lines instead of merging with nearby text. */
function insertPasted(view: EditorView, markdown: string, range: { from: number; to: number }) {
  let { from, to } = range;
  let text = markdown;
  if (markdown.includes('\n')) {
    const before = view.state.sliceDoc(view.state.doc.lineAt(from).from, from);
    const after = view.state.sliceDoc(to, view.state.doc.lineAt(to).to);
    if (before.trim()) {
      text = `\n\n${text}`;
      from -= before.length - before.trimEnd().length;
    }
    if (after.trim()) {
      text = `${text}\n\n`;
      to += after.length - after.trimStart().length;
    }
  }
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    userEvent: 'input.paste',
    scrollIntoView: true,
  });
}

/** Converts HTML on the clipboard to Markdown. ⌘/Ctrl+Shift+V pastes plain text. */
function richPaste(): Extension {
  let plain = false;
  return [
    EditorView.domEventHandlers({
      keydown(event) {
        plain =
          (event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'v';
        return false;
      },
      focus() {
        void loadConverter().catch(() => undefined);
        return false;
      },
      paste(event, view) {
        const forcePlain = plain;
        plain = false;
        const data = event.clipboardData;
        if (forcePlain || !data || view.state.readOnly) return false;
        if (Array.from(data.files).some((file) => file.type.startsWith('image/'))) return false;
        const html = data.getData('text/html');
        if (!html || !hasRichStructure(html)) return false;
        if (inCode(view.state, view.state.selection.main.from)) return false;
        const converter = loadedConverter();
        if (converter) {
          const markdown = converter.htmlToMarkdown(html);
          if (markdown === null) return false;
          event.preventDefault();
          insertPasted(view, markdown, view.state.selection.main);
          return true;
        }
        // The converter normally preloads on focus; if not, finish the paste once it arrives.
        event.preventDefault();
        const text = data.getData('text/plain');
        const doc = view.state.doc;
        const range = view.state.selection.main;
        const finish = (markdown: string) =>
          insertPasted(view, markdown, view.state.doc === doc ? range : view.state.selection.main);
        void loadConverter().then(
          (module) => finish(module.htmlToMarkdown(html) ?? text),
          () => finish(text),
        );
        return true;
      },
    }),
  ];
}

/* ---------- Typewriter scrolling ---------- */

/** Keeps the cursor line near the middle of the editor while typing or moving. */
export const typewriter: Extension = [
  EditorState.transactionExtender.of((transaction) => {
    if (!transaction.selection && !transaction.docChanged) return null;
    if (
      !transaction.isUserEvent('input') &&
      !transaction.isUserEvent('delete') &&
      !transaction.isUserEvent('select') &&
      !transaction.isUserEvent('undo') &&
      !transaction.isUserEvent('redo')
    )
      return null;
    const head = (transaction.selection ?? transaction.startState.selection).main.head;
    return { effects: EditorView.scrollIntoView(head, { y: 'center' }) };
  }),
  EditorView.theme({ '.cm-content': { paddingBottom: '45vh' } }),
];

/* ---------- Reporting to the app ---------- */

export interface CursorInfo {
  selection: TextCounts | null;
  inTable: boolean;
}

function reporter(onCursor: (info: CursorInfo) => void, view: { current: EditorView | null }) {
  return ViewPlugin.define((editor) => {
    view.current = editor;
    let last = '';
    const report = () => {
      const { main } = editor.state.selection;
      const text = main.empty ? '' : editor.state.sliceDoc(main.from, main.to);
      const line = editor.state.doc.lineAt(main.head).text;
      const inTable = line.includes('|') && tableAt(editor.state) !== null;
      const key = `${main.from}:${main.to}:${inTable}`;
      if (key === last) return;
      last = key;
      onCursor({ selection: text ? countText(text) : null, inTable });
    };
    report();
    return {
      update(update) {
        if (update.selectionSet || update.docChanged) report();
      },
      destroy() {
        if (view.current === editor) view.current = null;
      },
    };
  });
}

export function writingExtensions(options: {
  typewriter: boolean;
  /** Uses the browser's own spell checker, which CodeMirror turns off by default. */
  spellcheck?: boolean;
  onCursor: (info: CursorInfo) => void;
  view: { current: EditorView | null };
  /** Documents offered when typing [[; read on demand so the list can change. */
  documents?: () => readonly Linkable[];
}): Extension[] {
  // One source for the editor's lifetime: completion matches results to sources by identity.
  const completionData = [
    { autocomplete: slashCompletions },
    ...(options.documents ? [{ autocomplete: documentLinkCompletions(options.documents) }] : []),
  ];
  return [
    tableKeymap,
    EditorState.languageData.of(() => completionData),
    richPaste(),
    reporter(options.onCursor, options.view),
    ...(options.typewriter ? [typewriter] : []),
    ...(options.spellcheck ? [EditorView.contentAttributes.of({ spellcheck: 'true' })] : []),
  ];
}
