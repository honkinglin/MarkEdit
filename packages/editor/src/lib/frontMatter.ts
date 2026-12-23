export interface FrontMatter {
  fields: [string, string][];
  /** Raw text, for front matter that is not simple `key: value` lines. */
  raw: string;
  /** Last line of the block (the closing `---`), counted from 1. */
  endLine: number;
}

const unquote = (value: string) => value.trim().replace(/^(['"])(.*)\1$/, '$2');

/**
 * Splits YAML front matter (`---` on the first line, closed by `---` or `...`)
 * from a document. Its lines become blank in `body` so line numbers still match
 * the source.
 */
export function splitFrontMatter(value: string): { frontMatter: FrontMatter | null; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)(?:^|\r?\n)(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(value);
  if (!match || match.index !== 0) return { frontMatter: null, body: value };
  const block = match[0];
  const raw = match[1];
  const fields: [string, string][] = [];
  for (const line of raw.split(/\r?\n/)) {
    const field = /^([^\s:#-][^:]*):(?:\s+(.*))?$/.exec(line);
    if (field) fields.push([field[1].trim(), unquote(field[2] ?? '')]);
    else if (/^\s+-\s+/.test(line) && fields.length) {
      const last = fields[fields.length - 1];
      const item = unquote(line.replace(/^\s+-\s+/, ''));
      last[1] = last[1] ? `${last[1]}, ${item}` : item;
    }
  }
  const lines = block.split(/\r?\n/).length - (/\n$/.test(block) ? 1 : 0);
  return {
    frontMatter: { fields, raw, endLine: lines },
    body: '\n'.repeat(lines) + value.slice(block.length),
  };
}
