/**
 * Imports a folder or .zip of Markdown notes (an Obsidian vault, a Notion or
 * MarkEdit export): keeps the folders, stores the images the notes use, and turns
 * links between the notes into [[links]]. Loaded only when used.
 */
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { Nodes } from 'mdast';
import { remarkGfmParse, remarkMathParse } from '../../packages/editor/src/lib/parsePlugins';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';
import { MAX_SHRINKABLE_BYTES } from './assets';
import { linkName } from './docLinks';
import type { DocumentInput } from './documents';
import { normalizeFolder } from './folders';
import { normalizeTags } from './library';
import { MARKDOWN_FILE, MAX_MARKDOWN_BYTES } from './localFiles';
import { decodeText, readZip } from './unzip';

export const MAX_IMPORT_DOCUMENTS = 1000;

/** What was picked or dropped: files, or entries that may be folders. */
export type ImportSource = readonly (File | FileSystemEntry)[];

export interface SourceFile {
  path: string;
  size: number;
  blob: () => Promise<Blob>;
}

/** One replacement in a note; an image's text depends on where it gets stored. */
interface Edit {
  from: number;
  to: number;
  text: string | { image: SourceFile; render: (path: string) => string };
}
interface PlannedNote {
  name: string;
  folder: string;
  content: string;
  tags: string[];
  edits: Edit[];
}
export interface ImportPlan {
  /** Suggested folder to import into; '' when there is no obvious one. */
  name: string;
  notes: PlannedNote[];
  images: SourceFile[];
  folders: number;
  /** Notes that are too large or unreadable. */
  skipped: string[];
  /** Files that are neither notes nor images the notes use. */
  ignored: number;
  /** Images the notes refer to that are not there or cannot be stored. */
  missing: number;
}

export class ImportError extends Error {
  constructor(readonly reason: 'archive' | 'empty' | 'many') {
    super(reason);
  }
}

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};
const extensionOf = (path: string) => /\.([^./]+)$/.exec(path)?.[1].toLowerCase() ?? '';
const imageType = (path: string) => IMAGE_TYPES[extensionOf(path)] as string | undefined;
const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const directoryOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const isArchive = (name: string) => /\.zip$/i.test(name);
/** App settings, version control, and system files, such as `.obsidian` and `__MACOSX`. */
const isHidden = (path: string) =>
  path.split('/').some((part) => part.startsWith('.') || /^(__MACOSX|node_modules)$/i.test(part));
/** Notion adds a 32-digit id to every file and folder name. */
const withoutNotionId = (part: string) => part.replace(/(\S) [0-9a-f]{32}(?=(\.\w+)?$)/i, '$1');

const isEntry = (item: File | FileSystemEntry): item is FileSystemEntry => 'isDirectory' in item;

async function walk(entry: FileSystemEntry, parent: string, found: [string, File][]) {
  const path = parent ? `${parent}/${entry.name}` : entry.name;
  if (isHidden(path)) return;
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    found.push([path, file]);
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // Browsers return a directory in batches, ending with an empty one.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (!batch.length) return;
    for (const child of batch) await walk(child, path, found);
  }
}

async function openArchive(file: Blob, chinese: boolean): Promise<SourceFile[]> {
  const entries = await readZip(file, chinese).catch(() => {
    throw new ImportError('archive');
  });
  const files: SourceFile[] = [];
  for (const entry of entries) {
    if (isHidden(entry.path)) continue;
    // Notion wraps large exports in an outer archive.
    if (isArchive(entry.path) && !entries.some((other) => MARKDOWN_FILE.test(other.path)))
      files.push(...(await readZip(await entry.blob(), chinese).catch(() => [])));
    else files.push(entry);
  }
  return files.filter((entry) => !isHidden(entry.path));
}

/** Lists the files in what was picked, opening archives, and suggests a folder name. */
export async function collectFiles(source: ImportSource, chinese = false) {
  const found: [string, File][] = [];
  for (const item of source) {
    if (isEntry(item)) await walk(item, '', found);
    else found.push([item.webkitRelativePath || item.name, item]);
  }
  const files: SourceFile[] = [];
  let name = '';
  for (const [path, file] of found) {
    if (isArchive(path) && !path.includes('/')) {
      const stem = path.replace(/\.zip$/i, '');
      const entries = await openArchive(file, chinese);
      if (found.length === 1) {
        name = stem;
        files.push(...entries);
      } else for (const entry of entries) files.push({ ...entry, path: `${stem}/${entry.path}` });
    } else if (!isHidden(path)) files.push({ path, size: file.size, blob: async () => file });
  }
  // macOS stores accented and Korean names decomposed; links are usually composed.
  for (const [index, file] of files.entries())
    files[index] = { ...file, path: file.path.normalize('NFC').replace(/^\/+/, '') };
  // A single top folder becomes the suggested name rather than one more level.
  const top = files[0]?.path.split('/')[0];
  if (top && files.every((file) => file.path.startsWith(`${top}/`))) {
    name = top;
    for (const [index, file] of files.entries())
      files[index] = { ...file, path: file.path.slice(top.length + 1) };
  }
  return { name: normalizeFolder(withoutNotionId(name.normalize('NFC'))), files };
}

/** Finds files by exact path, then ignoring case. */
class PathIndex {
  private exact = new Map<string, SourceFile>();
  private folded = new Map<string, SourceFile>();
  private named = new Map<string, SourceFile>();
  constructor(files: readonly SourceFile[]) {
    for (const file of files) {
      this.exact.set(file.path, file);
      const lower = file.path.toLowerCase();
      if (!this.folded.has(lower)) this.folded.set(lower, file);
      if (!this.named.has(baseName(lower))) this.named.set(baseName(lower), file);
    }
  }
  private at(path: string) {
    const parts: string[] = [];
    for (const part of path.split('/')) {
      if (part === '..') {
        if (!parts.length) return undefined;
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    const clean = parts.join('/');
    return this.exact.get(clean) ?? this.folded.get(clean.toLowerCase());
  }
  /** Looks next to the note, then from the top; a bare name may be anywhere. */
  find(target: string, directory: string) {
    const path = target.normalize('NFC').replace(/\\/g, '/');
    return (
      (path.startsWith('/') ? undefined : this.at(`${directory}/${path}`)) ??
      this.at(path) ??
      (path.includes('/') ? undefined : this.named.get(path.toLowerCase()))
    );
  }
}

const decodeUrl = (url: string) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};
/** A path to a file of the import: not a web address, data URL, or anchor. */
const isLocal = (url: string) => !!url && !/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(url);
const escapeLabel = (text: string) => text.replace(/([[\]\\])/g, '\\$1');
const attribute = (tag: string, name: string) => {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(
    tag,
  );
  return match ? (match[1] ?? match[2] ?? match[3]) : undefined;
};

const parser = unified().use(remarkParse).use(remarkGfmParse).use(remarkMathParse);
const WIKI = /(!?)\[\[([^[\]\n|]*[^[\]\n|\\])(?:(\\?\|)([^[\]\n]+))?\]\]/g;

interface NoteFile {
  file: SourceFile;
  note: PlannedNote;
}
interface Lookup {
  images: PathIndex;
  notes: PathIndex;
  byPath: Map<string, PlannedNote>;
  /** Whether [[name]] would open this note and no other. */
  linkable: (note: PlannedNote) => boolean;
}

function planEdits({ file, note }: NoteFile, lookup: Lookup) {
  const { content } = note;
  let missing = 0;
  if (!/\]\(|\[\[|\]:|<img/i.test(content)) return missing;
  const directory = directoryOf(file.path);
  const title = (target: PlannedNote) => target.name.replace(/\.(md|markdown)$/i, '');

  const addImage = (from: number, to: number, url: string, render: (path: string) => string) => {
    if (!isLocal(url)) return;
    const image =
      lookup.images.find(decodeUrl(url), directory) ??
      lookup.images.find(decodeUrl(url.replace(/[?#].*$/, '')), directory);
    if (image) note.edits.push({ from, to, text: { image, render } });
    else missing += 1;
  };
  const findNote = (target: string) => {
    const found =
      lookup.notes.find(target, directory) ??
      lookup.notes.find(`${target}.md`, directory) ??
      lookup.notes.find(`${target}.markdown`, directory);
    return found && lookup.byPath.get(found.path);
  };

  const { frontMatter, body } = splitFrontMatter(content);
  // The body has one blank line for each front matter line, so offsets shift.
  const text = frontMatter ? body.slice(frontMatter.endLine) : content;
  const shift = content.length - text.length;

  const visit = (node: Nodes, inTable: boolean) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) return;
    const source = text.slice(start, end);
    const from = shift + start;
    const to = shift + end;
    if (node.type === 'image') {
      const match = /^(!\[[\s\S]*\]\(\s*)(?:<[^>\n]*>|\S*?)(\s+["'(][\s\S]*)?\s*\)$/.exec(source);
      if (match) addImage(from, to, node.url, (path) => `${match[1]}${path}${match[2] ?? ''})`);
      return;
    }
    if (node.type === 'definition') {
      const match = /^(\[[\s\S]*?\]:\s*)(?:<[^>\n]*>|\S+)([\s\S]*)$/.exec(source);
      if (match && imageType(node.url.replace(/[?#].*$/, '')))
        addImage(from, to, node.url, (path) => `${match[1]}${path}${match[2]}`);
      return;
    }
    if (node.type === 'html') {
      // Typora writes resized images as HTML, which the preview does not show.
      const tag = source.trim();
      const url = /^<img\s[^<>]*>$/i.test(tag) ? attribute(tag, 'src') : undefined;
      if (url)
        addImage(
          from,
          to,
          url,
          (path) => `![${escapeLabel(attribute(tag, 'alt') ?? '')}](${path})`,
        );
      return;
    }
    if (node.type === 'link') {
      const target = isLocal(node.url)
        ? lookup.notes.find(decodeUrl(node.url.replace(/#.*$/, '')), directory)
        : undefined;
      const linked = target && lookup.byPath.get(target.path);
      const first = node.children[0]?.position?.start.offset;
      const last = node.children.at(-1)?.position?.end.offset;
      if (linked && lookup.linkable(linked) && first !== undefined && last !== undefined) {
        const label = text.slice(first, last);
        const name = title(linked);
        const fragment = decodeUrl(/#(.+)$/.exec(node.url)?.[1] ?? '');
        const heading = fragment && !/[[\]|\n\\]/.test(fragment) ? `#${fragment}` : '';
        if (label === name && !heading) {
          note.edits.push({ from, to, text: `[[${name}]]` });
          return;
        }
        if (!/[[\]|\n\\]/.test(label)) {
          // A plain bar would end the table cell.
          const bar = inTable ? '\\|' : '|';
          note.edits.push({ from, to, text: `[[${name}${heading}${bar}${label}]]` });
          return;
        }
      }
    }
    if (node.type === 'text') {
      for (const match of source.matchAll(WIKI)) {
        const [whole, embed, written, bar, label] = match;
        const at = from + match.index;
        const target = written.trim();
        if (source[match.index - 1] === '\\') continue;
        if (embed) {
          if (!extensionOf(target) || MARKDOWN_FILE.test(target)) continue;
          if (!imageType(target)) continue;
          const alt = escapeLabel(baseName(target).replace(/\.[^.]*$/, ''));
          addImage(at, at + whole.length, target, (path) => `![${alt}](${path})`);
          continue;
        }
        // [[Folder/Note]] names the note with its folder; here the name is enough.
        const hash = target.indexOf('#');
        const name = hash < 0 ? target : target.slice(0, hash);
        const heading = hash < 0 ? '' : target.slice(hash);
        if (!name.includes('/')) continue;
        const linked = findNote(name);
        if (!linked) continue;
        const suffix = label === undefined ? '' : `${bar}${label}`;
        note.edits.push({
          from: at,
          to: at + whole.length,
          text: `[[${title(linked)}${heading}${suffix}]]`,
        });
      }
      return;
    }
    if ('children' in node)
      for (const child of node.children)
        visit(child as Nodes, inTable || node.type === 'tableCell');
  };
  for (const child of parser.parse(text).children) visit(child, false);
  return missing;
}

/** Tags from front matter, written as `[a, b]`, `a, b`, or a list. */
function frontMatterTags(content: string) {
  const field = splitFrontMatter(content).frontMatter?.fields.find(([key]) => /^tags?$/i.test(key));
  if (!field) return [];
  return normalizeTags(
    field[1]
      .replace(/^\[|\]$/g, '')
      .split(',')
      .map((tag) => tag.trim().replace(/^(['"])(.*)\1$/, '$2')),
  );
}

const pause = () => new Promise((resolve) => setTimeout(resolve));

/** Reads the notes and works out every change, without storing anything. */
export async function planImport(
  source: ImportSource,
  options: { existing?: readonly string[]; chinese?: boolean; signal?: AbortSignal } = {},
): Promise<ImportPlan> {
  const { existing = [], chinese = false, signal } = options;
  const { name, files } = await collectFiles(source, chinese);
  signal?.throwIfAborted();
  const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
  const noteFiles = files
    .filter((file) => MARKDOWN_FILE.test(file.path))
    .sort((a, b) => compare(a.path, b.path));
  if (!noteFiles.length) throw new ImportError('empty');
  if (noteFiles.length > MAX_IMPORT_DOCUMENTS) throw new ImportError('many');

  const skipped: string[] = [];
  const read: NoteFile[] = [];
  for (const file of noteFiles) {
    signal?.throwIfAborted();
    try {
      if (file.size > MAX_MARKDOWN_BYTES) throw new Error('Too large');
      const bytes = new Uint8Array(await (await file.blob()).arrayBuffer());
      const content = decodeText(bytes, chinese).replace(/\r\n?/g, '\n');
      const folder = directoryOf(file.path).split('/').map(withoutNotionId).join('/');
      read.push({
        file,
        note: {
          name: withoutNotionId(baseName(file.path)),
          folder: normalizeFolder(folder),
          content,
          tags: frontMatterTags(content),
          edits: [],
        },
      });
    } catch {
      skipped.push(file.path);
    }
  }

  const names = new Map<string, number>();
  for (const used of [...existing, ...read.map(({ note }) => note.name)])
    names.set(linkName(used), (names.get(linkName(used)) ?? 0) + 1);
  const lookup: Lookup = {
    images: new PathIndex(
      files.filter((file) => imageType(file.path) && file.size <= MAX_SHRINKABLE_BYTES),
    ),
    notes: new PathIndex(read.map(({ file }) => file)),
    byPath: new Map(read.map(({ file, note }) => [file.path, note])),
    linkable: (note) => names.get(linkName(note.name)) === 1 && !/[[\]|]/.test(note.name),
  };
  let missing = 0;
  let last = performance.now();
  for (const entry of read) {
    missing += planEdits(entry, lookup);
    // Large collections take a while; keep the page responsive.
    if (performance.now() - last > 40) {
      await pause();
      signal?.throwIfAborted();
      last = performance.now();
    }
  }
  const notes = read.map(({ note }) => note);
  const images = new Set<SourceFile>();
  for (const { edits } of notes)
    for (const { text } of edits) if (typeof text !== 'string') images.add(text.image);
  return {
    name,
    notes,
    images: [...images],
    folders: new Set(notes.map((note) => note.folder).filter(Boolean)).size,
    skipped,
    ignored: files.length - noteFiles.length - images.size,
    missing,
  };
}

/** Stores the images and returns the documents to create, inside `folder`. */
export async function prepareImport(
  plan: ImportPlan,
  options: {
    folder: string;
    storeImage: (image: Blob) => Promise<string>;
    onProgress?: (done: number, total: number) => void;
    signal?: AbortSignal;
  },
): Promise<{ documents: DocumentInput[]; failedImages: number }> {
  const stored = new Map<SourceFile, string>();
  let failedImages = 0;
  for (const [index, image] of plan.images.entries()) {
    options.signal?.throwIfAborted();
    options.onProgress?.(index, plan.images.length);
    try {
      const blob = await image.blob();
      stored.set(
        image,
        await options.storeImage(new Blob([blob], { type: imageType(image.path) })),
      );
    } catch {
      // The note keeps its original reference.
      failedImages += 1;
    }
  }
  options.signal?.throwIfAborted();
  const documents = plan.notes.map(({ name, folder, content, tags, edits }) => {
    let text = content;
    for (const edit of [...edits].sort((a, b) => b.from - a.from)) {
      let insert: string;
      if (typeof edit.text === 'string') insert = edit.text;
      else {
        const path = stored.get(edit.text.image);
        if (!path) continue;
        insert = edit.text.render(path);
      }
      text = text.slice(0, edit.from) + insert + text.slice(edit.to);
    }
    return {
      name,
      content: text,
      folder: normalizeFolder(`${options.folder}/${folder}`),
      ...(tags.length && { tags }),
    };
  });
  return { documents, failedImages };
}
