/**
 * Splits a document into slides. A `---` line with a blank line (or the start
 * of the document) above it separates slides; without one, slides start at
 * each level 1 or 2 heading. Front matter and fenced code are respected.
 */
export function splitSlides(markdown: string): string[] {
  const lines = withoutFrontMatter(markdown).split(/\r?\n/);
  const breaks = scan(lines, (line, previous) => /^---\s*$/.test(line) && !previous.trim());
  const slides: string[] = [];
  if (breaks.size) {
    let current: string[] = [];
    lines.forEach((line, index) => {
      if (breaks.has(index)) {
        slides.push(current.join('\n'));
        current = [];
      } else current.push(line);
    });
    slides.push(current.join('\n'));
  } else {
    const starts = scan(lines, (line) => /^ {0,3}#{1,2}(\s|$)/.test(line));
    let current: string[] = [];
    lines.forEach((line, index) => {
      if (starts.has(index)) {
        slides.push(current.join('\n'));
        current = [];
      }
      current.push(line);
    });
    slides.push(current.join('\n'));
  }
  const kept = slides.map((slide) => slide.trim()).filter(Boolean);
  return kept.length ? kept : [''];
}

/** Indexes of lines outside fenced code that `match` accepts. */
function scan(lines: string[], match: (line: string, previous: string) => boolean) {
  const found = new Set<number>();
  let fence: string | null = null;
  lines.forEach((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        !/\S/.test(line.trim().slice(marker.length))
      )
        fence = null;
      return;
    }
    if (marker) {
      fence = marker;
      return;
    }
    if (match(line, index ? lines[index - 1] : '')) found.add(index);
  });
  return found;
}

function withoutFrontMatter(markdown: string) {
  const match = /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(markdown);
  return match ? markdown.slice(match[0].length) : markdown;
}
