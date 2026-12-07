/**
 * Organizing documents: tags, pinning, sorting, and filtering for the sidebar.
 * Tags and pins live on the document record and travel with backups.
 */
export type SortOrder = 'updated' | 'name' | 'created';

export interface Organized {
  id: string;
  name: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  tags?: string[];
  pinned?: boolean;
}

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 32;

/** Trims, collapses spaces, drops a leading #, and removes case-insensitive duplicates. */
export function normalizeTags(tags: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH);
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length === MAX_TAGS) break;
  }
  return result;
}

export const tagsOf = (doc: Pick<Organized, 'tags'>) => doc.tags ?? [];
const hasTag = (doc: Pick<Organized, 'tags'>, tag: string) =>
  tagsOf(doc).some((entry) => entry.toLocaleLowerCase() === tag.toLocaleLowerCase());

/** Every tag used by open documents, with how many documents carry it, sorted by name. */
export function tagCounts(documents: readonly Organized[], locale?: string) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const doc of documents) {
    if (doc.deletedAt !== null) continue;
    for (const tag of tagsOf(doc)) {
      const key = tag.toLocaleLowerCase();
      const entry = counts.get(key);
      if (entry) entry.count += 1;
      else counts.set(key, { name: tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name, locale));
}

export function sortDocuments<T extends Organized>(
  documents: readonly T[],
  order: SortOrder,
  locale?: string,
): T[] {
  const sorted = [...documents];
  if (order === 'name')
    sorted.sort(
      (a, b) =>
        a.name.localeCompare(b.name, locale, { numeric: true, sensitivity: 'base' }) ||
        b.updatedAt - a.updatedAt,
    );
  else if (order === 'created') sorted.sort((a, b) => b.createdAt - a.createdAt);
  else sorted.sort((a, b) => b.updatedAt - a.updatedAt);
  return sorted;
}

/** Splits the visible documents into pinned and other, after filtering and sorting. */
export function libraryView<T extends Organized>(
  documents: readonly T[],
  options: { query: string; tag: string | null; trash: boolean; order: SortOrder; locale?: string },
) {
  const query = options.query.toLocaleLowerCase();
  const visible = sortDocuments(
    documents.filter(
      (doc) =>
        (doc.deletedAt !== null) === options.trash &&
        (!options.tag || hasTag(doc, options.tag)) &&
        (!query ||
          `${doc.name}\n${doc.content}\n${tagsOf(doc).join(' ')}`
            .toLocaleLowerCase()
            .includes(query)),
    ),
    options.order,
    options.locale,
  );
  if (options.trash) return { pinned: [] as T[], others: visible };
  return {
    pinned: visible.filter((doc) => doc.pinned),
    others: visible.filter((doc) => !doc.pinned),
  };
}

export type TagState = 'all' | 'some' | 'none';

/** For the tag editor: whether each known tag is on all, some, or none of the selected documents. */
export function tagStates(selected: readonly Organized[], known: readonly string[]) {
  return known.map((tag) => {
    const count = selected.filter((doc) => hasTag(doc, tag)).length;
    const state: TagState = count === 0 ? 'none' : count === selected.length ? 'all' : 'some';
    return { tag, state };
  });
}

/** Applies tag editor choices: `all` adds, `none` removes, `some` leaves each document as it was. */
export function applyTagStates(
  doc: Organized,
  states: readonly { tag: string; state: TagState }[],
) {
  let tags = [...tagsOf(doc)];
  for (const { tag, state } of states) {
    if (state === 'some') continue;
    tags = tags.filter((entry) => entry.toLocaleLowerCase() !== tag.toLocaleLowerCase());
    if (state === 'all') tags.push(tag);
  }
  return normalizeTags(tags);
}
