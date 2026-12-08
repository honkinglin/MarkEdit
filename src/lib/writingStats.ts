/**
 * Word counts that work for mixed Chinese/Japanese/Korean and Latin text, plus
 * per-document word goals kept in localStorage.
 */
export interface TextCounts {
  /** CJK characters count one each; other scripts count runs of letters and digits. */
  words: number;
  /** Characters excluding whitespace. */
  characters: number;
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const WORD = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;

/** Removes Markdown syntax that is not prose: URLs, HTML tags, and image or link targets. */
function prose(markdown: string) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/<[^>\n]+>/g, ' ')
    .replace(/\bhttps?:\/\/\S+/g, ' ');
}

function measure(markdown: string) {
  const text = prose(markdown);
  const cjk = text.match(CJK)?.length ?? 0;
  const latin = text.replace(CJK, ' ').match(WORD)?.length ?? 0;
  return { cjk, latin };
}
const minutesFor = (cjk: number, latin: number) => {
  const minutes = cjk / 400 + latin / 230;
  return minutes === 0 ? 0 : Math.max(1, Math.round(minutes));
};

export function countText(markdown: string): TextCounts {
  const { cjk, latin } = measure(markdown);
  return {
    words: cjk + latin,
    characters: Array.from(markdown.replace(/\s/g, '')).length,
  };
}

/** Minutes to read at about 400 CJK characters or 230 words a minute. */
export function readingMinutes(markdown: string) {
  const { cjk, latin } = measure(markdown);
  return minutesFor(cjk, latin);
}

/** Counts and reading time in one pass over the text, for the status bar. */
export function textStats(markdown: string): TextCounts & { minutes: number } {
  const { cjk, latin } = measure(markdown);
  let characters = 0;
  // Counts code points without building an array of the whole document.
  for (const char of markdown) if (!/\s/.test(char)) characters += 1;
  return { words: cjk + latin, characters, minutes: minutesFor(cjk, latin) };
}

const GOALS_KEY = 'markedit-goals';

export function readGoals(): Record<string, number> {
  try {
    const value = JSON.parse(localStorage.getItem(GOALS_KEY) ?? '{}') as unknown;
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0,
      ),
    );
  } catch {
    return {};
  }
}

export function writeGoals(goals: Record<string, number>) {
  try {
    localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
  } catch {
    // Goals are a convenience; ignore storage failures.
  }
}
