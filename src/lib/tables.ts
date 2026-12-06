/**
 * GitHub-flavored Markdown table editing: parsing the table around a line,
 * aligning its columns, and mapping between cells and text offsets.
 */
export type Align = 'left' | 'center' | 'right' | null;

export interface Table {
  /** Row 0 is the header. Cells are trimmed text, escaped pipes kept as `\|`. */
  rows: string[][];
  align: Align[];
}

const DELIMITER_CELL = /^\s*:?-+:?\s*$/;

/** Splits a row on unescaped pipes, dropping the optional outer ones. */
export function splitRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '\\' && index + 1 < line.length) {
      current += char + line[index + 1];
      index += 1;
    } else if (char === '|') {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  const trimmed = line.trim();
  if (trimmed.startsWith('|')) cells.shift();
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|') && cells.length > 0) cells.pop();
  return cells.map((cell) => cell.trim());
}

export const isRow = (line: string) => /\|/.test(line) && line.trim() !== '';
export const isDelimiter = (line: string) => {
  if (!isRow(line)) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => DELIMITER_CELL.test(cell));
};

/**
 * Finds the table containing `line` (0-based) in `lines`. A table is a header
 * row, a delimiter row, and any following rows that contain a pipe.
 */
export function findTable(lines: readonly string[], line: number) {
  if (!isRow(lines[line] ?? '')) return null;
  let start = line;
  while (start > 0 && isRow(lines[start - 1])) start -= 1;
  // The header is the row right before the first delimiter at or after start.
  for (let header = start; header <= line; header += 1) {
    if (!isDelimiter(lines[header + 1] ?? '')) continue;
    let end = header + 1;
    while (end + 1 < lines.length && isRow(lines[end + 1]) && !isDelimiter(lines[end + 1]))
      end += 1;
    if (line >= header && line <= end) return { start: header, end };
  }
  return null;
}

export function parseTable(lines: readonly string[]): Table {
  const [header, delimiter, ...body] = lines;
  const align = splitRow(delimiter).map((cell): Align => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
  });
  const rows = [splitRow(header), ...body.map(splitRow)];
  const width = Math.max(align.length, ...rows.map((row) => row.length));
  return {
    rows: rows.map((row) => [...row, ...Array<string>(width - row.length).fill('')]),
    align: [...align, ...Array<Align>(width - align.length).fill(null)],
  };
}

/** Display width: East Asian wide characters and emoji take two columns. */
export function displayWidth(text: string) {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (
      code < 0x20 ||
      (code >= 0x300 && code <= 0x36f) ||
      code === 0x200d ||
      (code >= 0xfe00 && code <= 0xfe0f)
    )
      continue;
    width +=
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff) ||
      (code >= 0x20000 && code <= 0x3fffd)
        ? 2
        : 1;
  }
  return width;
}

export interface FormattedTable {
  text: string;
  /** For each row (header, then body; the delimiter is skipped) and column: [from, to] of the cell text within `text`. */
  cells: [number, number][][];
}

/** Writes the table with padded, aligned columns. */
export function formatTable(table: Table, indent = ''): FormattedTable {
  const widths = table.align.map((_, column) =>
    Math.max(3, ...table.rows.map((row) => displayWidth(row[column] ?? ''))),
  );
  const pad = (text: string, column: number) => {
    const space = widths[column] - displayWidth(text);
    const align = table.align[column];
    if (align === 'right') return ' '.repeat(space) + text;
    if (align === 'center') {
      const left = Math.floor(space / 2);
      return ' '.repeat(left) + text + ' '.repeat(space - left);
    }
    return text + ' '.repeat(space);
  };
  const delimiter = table.align.map((align, column) => {
    const dashes = widths[column] - (align === 'center' ? 2 : align ? 1 : 0);
    const line = '-'.repeat(dashes);
    return align === 'center'
      ? `:${line}:`
      : align === 'right'
        ? `${line}:`
        : align === 'left'
          ? `:${line}`
          : line;
  });
  const cells: [number, number][][] = [];
  const lines: string[] = [];
  let offset = 0;
  const writeRow = (row: string[], record: boolean) => {
    let line = `${indent}|`;
    const positions: [number, number][] = [];
    row.forEach((cell, column) => {
      const padded = record ? pad(cell, column) : cell;
      const lead = padded.length - padded.trimStart().length;
      const from = offset + line.length + 1 + (cell ? lead : 0);
      positions.push([from, from + cell.length]);
      line += ` ${padded} |`;
    });
    if (record) cells.push(positions);
    lines.push(line);
    offset += line.length + 1;
  };
  writeRow(table.rows[0], true);
  writeRow(delimiter, false);
  for (const row of table.rows.slice(1)) writeRow(row, true);
  return { text: lines.join('\n'), cells };
}

/** Which cell (row index into Table.rows, -1 for the delimiter) a column offset in a line falls in. */
export function cellAt(line: string, offset: number) {
  let column = 0;
  let started = !line.trimStart().startsWith('|');
  for (let index = 0; index < Math.min(offset, line.length); index += 1) {
    const char = line[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '|') {
      if (started) column += 1;
      started = true;
    }
  }
  return Math.max(0, column);
}

export function emptyRow(width: number) {
  return Array<string>(width).fill('');
}
