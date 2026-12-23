/**
 * Splits a document into parts that can be parsed on their own, so an edit in a
 * long document only parses the part it touches.
 *
 * A cut is made only where Markdown guarantees that nothing is still open: before
 * an unindented heading or paragraph that follows a blank line, outside fenced
 * code, math, and HTML blocks. When a line can be read in two ways, both are kept
 * in mind and no cut is made until they agree, so the worst case is a larger part.
 */
export interface MarkdownPart {
  source: string;
  /** Lines before this part in the whole document. */
  line: number;
}
export interface SplitMarkdown {
  parts: MarkdownPart[];
  /** Link definitions (`[name]: url`), which apply to every part. */
  definitions: string;
}

/** Shorter documents gain nothing from being split. */
const MIN_LENGTH = 8_000;
/** Long sections are also cut between paragraphs. */
const PARAGRAPH_CUT = 1_500;
const PARAGRAPH_CUT_ALWAYS = 12_000;

/**
 * Something that hides blank lines and headings. `nested` ones sit in a list item
 * and end with it, at the next unindented line.
 */
interface Open {
  nested: boolean;
  /** The fence that closes it, or null when `end` does. */
  fence: string | null;
  /** Found in the line that closes it; null for HTML that a blank line ends. */
  end: RegExp | null;
}

const HTML_BLOCKS: [RegExp, RegExp][] = [
  [/^<(?:script|pre|style|textarea)(?:[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<!\[CDATA\[/, /\]\]>/],
  [/^<![a-z]/i, />/],
];
const BLANK = /^[ \t\r]*$/;

/** What `text` (a line without its indentation) opens, if anything. */
function opening(text: string): Omit<Open, 'nested'> | null {
  const fence = /^(?:(`{3,})[^`]*|(~{3,}).*|(\${2,})[^$]*)$/.exec(text);
  if (fence) return { fence: fence[1] ?? fence[2] ?? fence[3], end: null };
  if (text[0] !== '<') return null;
  for (const [start, end] of HTML_BLOCKS)
    if (start.test(text)) return end.test(text) ? null : { fence: null, end };
  return /^<[/a-z]/i.test(text) ? { fence: null, end: null } : null;
}

function closes(open: Open, line: string, indent: number, text: string) {
  if (open.fence === null) return open.end !== null && open.end.test(line);
  const { fence } = open;
  if (indent > 3 && !open.nested) return false;
  const marker = text.trimEnd();
  return marker.length >= fence.length && marker === fence[0].repeat(marker.length);
}

/** Every reading of the document after `line`; null means nothing is open. */
function advance(states: (Open | null)[], line: string): (Open | null)[] {
  if (BLANK.test(line)) {
    if (!states.some((state) => state && !state.fence && !state.end)) return states;
    const left = states.filter((state) => state && (state.fence || state.end));
    return [null, ...left];
  }
  const prefix = /^[ \t]*/.exec(line)![0];
  const text = line.slice(prefix.length).replace(/\r$/, '');
  const indent = prefix.includes('\t') ? 4 : prefix.length;
  if (states.length === 1 && states[0] === null && indent > 3) return states;
  const next: (Open | null)[] = [];
  const add = (state: Open | null) => {
    if (
      !next.some(
        (other) =>
          other === state ||
          (other &&
            state &&
            other.nested === state.nested &&
            other.fence === state.fence &&
            other.end === state.end),
      )
    )
      next.push(state);
  };
  for (const state of states) {
    // A nested block ends with its list item.
    if (state && !(state.nested && indent < 2)) {
      add(closes(state, line, indent, text) ? null : state);
      continue;
    }
    const opened = indent <= 3 ? opening(text) : null;
    if (!opened) add(null);
    else {
      add({ ...opened, nested: false });
      // Whether a tag starts an HTML block depends on more than this line.
      if (!opened.fence && !opened.end) add(null);
      // Indented this far, it may instead belong to a list item.
      if (indent >= 2) add({ ...opened, nested: true });
    }
  }
  return next;
}

/** Cuts depend on nearby text only, so an edit does not move the later ones. */
function cutsHere(line: string) {
  let hash = 0;
  for (let index = 0; index < Math.min(line.length, 24); index += 1)
    hash = (hash * 31 + line.charCodeAt(index)) | 0;
  return (hash & 3) === 0;
}

const DEFINITION =
  /^\[(?!\^)[^[\]\\]*[^[\]\\\s][^[\]\\]*\]:[ \t]*(?:<[^<>\\]*>|[^\s<\\]\S*)(?:[ \t]+(?:"[^"\\]*"|'[^'\\]*'|\([^()\\]*\)))?[ \t]*$/;

/** Returns the parts, or a single one when the document has to be parsed as a whole. */
export function splitMarkdown(markdown: string, minLength = MIN_LENGTH): SplitMarkdown {
  const whole = { parts: [{ source: markdown, line: 0 }], definitions: '' };
  if (markdown.length < minLength) return whole;
  const lines = markdown.split('\n');
  // Lone carriage returns are line endings too, which this scan does not follow.
  if (/\r(?!\n)/.test(markdown)) return whole;
  const parts: MarkdownPart[] = [];
  const definitions: string[] = [];
  let states: (Open | null)[] = [null];
  let first = 0;
  let length = 0;
  let previousBlank = true;
  let previousDefinition = false;
  for (let number = 0; number < lines.length; number += 1) {
    const line = lines[number];
    const clear = states.every((state) => state === null || state.nested);
    if (previousBlank && length > 0 && clear) {
      const heading = /^#{1,6}(?:[ \t\r]|$)/.test(line);
      if (
        heading ||
        (length > PARAGRAPH_CUT &&
          /^\p{L}/u.test(line) &&
          (length > PARAGRAPH_CUT_ALWAYS || cutsHere(line)))
      ) {
        parts.push({ source: lines.slice(first, number).join('\n'), line: first });
        first = number;
        length = 0;
      }
    }
    let definition = false;
    if (line.includes(']:')) {
      // Text in code cannot define a link.
      const code = states.length === 1 && states[0] !== null && !states[0].nested;
      if (!code) {
        definition =
          states.length === 1 &&
          states[0] === null &&
          (previousBlank || previousDefinition) &&
          DEFINITION.test(line.trimEnd());
        // Footnotes, and definitions in quotes, lists, or over several lines.
        if (!definition) return whole;
        definitions.push(line.trimEnd());
      }
    }
    // A title may follow on the next line.
    if (previousDefinition && !definition && !BLANK.test(line)) return whole;
    states = advance(states, line);
    length += line.length + 1;
    previousBlank = BLANK.test(line);
    previousDefinition = definition;
  }
  parts.push({ source: lines.slice(first).join('\n'), line: first });
  return parts.length > 1 ? { parts, definitions: definitions.join('\n') } : whole;
}

/**
 * Gives each part an identity that survives edits elsewhere: unchanged parts at
 * both ends keep theirs, so their rendered output (and its state) stays in place.
 */
export function matchParts(
  previous: { sources: readonly string[]; keys: readonly number[] },
  sources: readonly string[],
): number[] {
  const old = previous.sources;
  const shorter = Math.min(old.length, sources.length);
  let start = 0;
  while (start < shorter && old[start] === sources[start]) start += 1;
  let end = 0;
  while (end < shorter - start && old[old.length - 1 - end] === sources[sources.length - 1 - end])
    end += 1;
  let fresh = previous.keys.reduce((highest, key) => Math.max(highest, key), -1) + 1;
  return sources.map((_, index) => {
    if (index < start) return previous.keys[index];
    const fromEnd = sources.length - index;
    if (fromEnd <= end) return previous.keys[old.length - fromEnd];
    return index < old.length - end ? previous.keys[index] : fresh++;
  });
}
