/** Lightweight full-text search over the local library, used by the command menu. */
export interface SearchableDocument {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
  deletedAt: number | null;
}

export interface DocumentMatch<T extends SearchableDocument = SearchableDocument> {
  document: T;
  /** A short excerpt around the first content match; empty when only the title matched. */
  snippet: string;
}

const fold = (text: string) => text.toLocaleLowerCase();
export const searchTokens = (query: string) => fold(query).split(/\s+/).filter(Boolean);

function excerpt(content: string, tokens: string[], radius = 40) {
  const folded = fold(content);
  let index = -1;
  for (const token of tokens) {
    const at = folded.indexOf(token);
    if (at !== -1 && (index === -1 || at < index)) index = at;
  }
  if (index === -1) return '';
  const start = Math.max(0, index - radius);
  const end = Math.min(content.length, index + radius * 2);
  const text = content
    .slice(start, end)
    // Drop Markdown punctuation so the excerpt reads like prose.
    .replace(/[*_`#>|~]+|!?\[|\]\([^)]*\)?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${start > 0 ? '…' : ''}${text}${end < content.length ? '…' : ''}`;
}

/**
 * Every query word must appear in the title or the content. Title matches rank
 * first, then the most recently edited. An empty query lists recent documents.
 */
export function searchDocuments<T extends SearchableDocument>(
  documents: T[],
  query: string,
  limit = 8,
): DocumentMatch<T>[] {
  const open = documents.filter((doc) => doc.deletedAt === null);
  const tokens = searchTokens(query);
  if (tokens.length === 0)
    return [...open]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map((document) => ({ document, snippet: '' }));
  const scored: { match: DocumentMatch<T>; score: number }[] = [];
  for (const document of open) {
    const name = fold(document.name);
    const content = fold(document.content);
    let titleHits = 0;
    let matched = true;
    for (const token of tokens) {
      if (name.includes(token)) titleHits += 1;
      else if (!content.includes(token)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;
    const contentTokens = tokens.filter((token) => !name.includes(token));
    scored.push({
      match: {
        document,
        snippet: excerpt(document.content, contentTokens.length ? contentTokens : tokens),
      },
      score: titleHits,
    });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.match.document.updatedAt - a.match.document.updatedAt)
    .slice(0, limit)
    .map(({ match }) => match);
}
