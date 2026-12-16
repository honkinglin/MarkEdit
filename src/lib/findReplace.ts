export interface FindOptions {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regexp: boolean;
}

export interface LineMatch {
  /** 1-based line number. */
  line: number;
  text: string;
  /** Match ranges within `text`. */
  ranges: [number, number][];
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordChar = '[\\p{L}\\p{N}_]';

/**
 * Builds the global pattern for a search, or an error message key for an
 * invalid regular expression. An empty query matches nothing.
 */
export function buildPattern(options: FindOptions): RegExp | 'invalid' | null {
  if (!options.query) return null;
  let source = options.regexp ? options.query : escape(options.query);
  if (options.wholeWord) source = `(?<!${wordChar})(?:${source})(?!${wordChar})`;
  try {
    return new RegExp(source, `gmu${options.caseSensitive ? '' : 'i'}`);
  } catch {
    return 'invalid';
  }
}

/** Calls `visit` for each non-empty match; empty matches are skipped. */
function eachMatch(text: string, pattern: RegExp, visit: (match: RegExpExecArray) => void) {
  pattern.lastIndex = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match[0] === '') {
      pattern.lastIndex += text.codePointAt(pattern.lastIndex)! > 0xffff ? 2 : 1;
      if (pattern.lastIndex > text.length) break;
      continue;
    }
    visit(match);
  }
}

export function countMatches(text: string, pattern: RegExp) {
  let count = 0;
  eachMatch(text, pattern, () => (count += 1));
  return count;
}

/** Lines that contain matches, up to `limit` lines. */
export function matchingLines(text: string, pattern: RegExp, limit = Infinity): LineMatch[] {
  const lines: LineMatch[] = [];
  let lineStart = 0;
  let lineNumber = 1;
  let last: LineMatch | null = null;
  eachMatch(text, pattern, (match) => {
    const start = match.index;
    if (lines.length >= limit && (!last || start > lineStart + last.text.length)) return;
    while (true) {
      const end = text.indexOf('\n', lineStart);
      if (end === -1 || end >= start) break;
      lineStart = end + 1;
      lineNumber += 1;
    }
    if (!last || last.line !== lineNumber) {
      if (lines.length >= limit) return;
      const end = text.indexOf('\n', lineStart);
      last = {
        line: lineNumber,
        text: text.slice(lineStart, end === -1 ? undefined : end),
        ranges: [],
      };
      lines.push(last);
    }
    const to = Math.min(start + match[0].length, lineStart + last.text.length);
    last.ranges.push([start - lineStart, to - lineStart]);
  });
  return lines;
}

/**
 * Replaces every match. With a regular expression the replacement can use
 * `$1`, `$&`, and `$$`; otherwise it is inserted literally.
 */
export function replaceMatches(
  text: string,
  pattern: RegExp,
  replacement: string,
  regexp: boolean,
) {
  let count = 0;
  let result = '';
  let from = 0;
  eachMatch(text, pattern, (match) => {
    count += 1;
    result += text.slice(from, match.index);
    result += regexp ? expand(replacement, match) : replacement;
    from = match.index + match[0].length;
  });
  return { text: count ? result + text.slice(from) : text, count };
}

function expand(replacement: string, match: RegExpExecArray) {
  return replacement.replace(
    /\$(\$|&|\d{1,2}|<([^>]*)>)/g,
    (token, what: string, name?: string) => {
      if (what === '$') return '$';
      if (what === '&') return match[0];
      if (name !== undefined) return match.groups?.[name] ?? token;
      const index = Number(what);
      return index > 0 && index < match.length ? (match[index] ?? '') : token;
    },
  );
}
