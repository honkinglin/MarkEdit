<div align="center">

# MarkEdit

**A focused space for writing. A complete workflow for Markdown.**

Local-first Markdown workspace · Composable React editor

[![CI](https://github.com/honkinglin/MarkEdit/actions/workflows/ci.yml/badge.svg)](https://github.com/honkinglin/MarkEdit/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-166534.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](packages/editor/README.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](tsconfig.json)

[Live demo](https://markedit-seven.vercel.app) · [Quick start](#quick-start) · [React components](#react-components) · [Architecture](project/ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

</div>

![MarkEdit workspace with document navigation, source editing, and live preview](assets/workbench.png)

MarkEdit brings writing, previewing, document management, and version recovery into one workspace. No account or backend setup is required. Write technical notes, maintain a README, or organize documents with formulas and diagrams.

The same editing capabilities are available as standalone React editor and preview components, ready to embed in your own application.

## Built for thoughtful writing

| Capability               | What you get                                                                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Focused editing**      | CodeMirror 6, formatting tools and shortcuts, search and replace, undo and redo, edit, split, preview, and focus modes, and typewriter scrolling.                                                    |
| **Rich expression**      | GFM tables and task lists, KaTeX formulas, Mermaid diagrams, and on-demand syntax highlighting.                                                                                                      |
| **Organized documents**  | Multiple documents, search, autosave, trash, version snapshots, and cross-tab synchronization.                                                                                                       |
| **Long-form navigation** | A heading outline that follows your position and reorders whole sections (drag, Alt+↑/↓, or the arrows on touch screens), unique anchors, source and preview navigation, and synchronized scrolling. |
| **Portable content**     | Open and drop .md files, save back to them in Chromium browsers, Markdown, zip, HTML, and PDF export, copy as rich text, local images, and backups.                                                  |
| **Everyday comfort**     | A command menu that also searches your documents, keyboard shortcuts, light and dark themes, adjustable panes, and responsive layouts.                                                               |

### Your documents stay in your browser

MarkEdit stores documents in IndexedDB and saves as you type. If you close or reload the page before a save finishes, the unsaved text is restored on your next visit. Version snapshots, recoverable trash, and exportable backups help you recover and move your work.

**Optional Dropbox sync.** Connect Dropbox in **Storage and backup** to keep documents and images in step across devices. Files are copied as plain `.md` files to `Apps/MarkEdit` in your Dropbox, straight from your browser; MarkEdit has no server and never sees them. When a document changed on both sides, both versions are kept, and a banner offers to compare them. Sync needs an app key at build time; see [Dropbox sync setup](project/DROPBOX_SYNC.md).

Without sync, clearing site data deletes local documents, so export backups regularly. **Storage and backup** in the More menu shows whether the browser has agreed to keep your data, how much space is used, and when you last backed up; MarkEdit reminds you when a backup is overdue.

In Chrome and Edge, files opened with **Open Markdown files…** (or dropped onto the page) stay linked: ⌘/Ctrl S saves the document and writes the file on disk. **Save to file…** links a document to a new file. Other browsers import the file as a copy.

**Share without a server.** A read-only share link stores the document, compressed, in the URL fragment (`#share=…`). Fragments are never sent to the hosting server. Recipients see a read-only view and can save a copy; pasted images stay in your browser and are not included.

**Works offline and installs as an app.** After the first visit, a service worker keeps the app shell available offline, and supporting browsers offer _Install app_ from the More menu. New versions are announced in the app and applied when you choose to reload. External images in your documents still send requests to their image hosts.

**Bring your notes with you.** More menu → **Import folder or .zip…** (or drop either on the page) brings in an Obsidian vault, a Notion export, a MarkEdit export, or any folder of Markdown files. Folders are kept, the images the notes use are stored, front matter tags become tags, and links between notes become `[[links]]`, including `![[image]]` embeds and links to headings. You see what was found and choose the destination first; existing documents are never changed. Up to 1,000 notes at a time. Exporting several documents as a .zip keeps their folders too.

### Organize your library

- **Find and replace.** ⌘/Ctrl F opens a find bar at the top of the editor with a match count and toggles for case, whole word, and regular expressions; ⌥⌘/Ctrl Alt F also shows the replace field. ⌘/Ctrl Shift F (or More menu → Find and replace in all documents) searches every document, lists matching lines (click one to open it there), and replaces everywhere at once; each changed document keeps its previous text in Version history.
- **Reorder sections.** In the outline, drag a heading, press Alt+↑/↓ on it, or use its arrows (always shown on touch screens) to move the heading with everything under it, subsections included. A section moves among its siblings with the keyboard; dragging can place it anywhere. ⌘/Ctrl Z undoes a move.
- **Rename a heading.** Press F2 on it in the outline, click its pencil, or run **Rename heading…** from the command menu. Links to it are updated with it: `[[Name#Heading]]` in all documents, and `[[#Heading]]`, `#anchors`, and table of contents entries in the same one. Editing a heading in the text leaves links as they are.
- **Present as slides.** More menu → Present as slides shows the open document full screen, one slide at a time. A line holding only `---` (with a blank line above it) starts a new slide; documents without one get a slide per level 1 or 2 heading. Arrow keys, Space, Home/End, or a swipe move between slides; F toggles full screen and Esc ends. Loaded only when used.
- **Templates.** More menu → New from template starts a document from meeting notes, a daily journal, a project plan, a weekly review, a README, a blog post (with front matter), or slides, filled in with today's date and previewed before you choose. **Your own templates:** documents in a top-level folder named `Templates` (or `模板`) are offered first; the command menu's **Save a copy as template** puts one there. `{{date}}`, `{{time}}`, and `{{title}}` are filled in, and `{{date:DD.MM.YYYY}}` sets a format, as in Obsidian. Tags are carried over.
- **Folders.** Create folders (and subfolders) from the sidebar, then move documents with a row's ⋯ menu, the bulk bar, or by dragging. Folders can be collapsed and renamed, and they sync as Dropbox folders and travel with backups. Searching or filtering by tag lists documents flat with their folder.
- **Document map.** More menu → Document map shows every document as a dot and every `[[link]]` as a line; click or press Enter on a dot to open it.
- **Tags and pins.** Tag documents from a row's ⋯ menu and filter the sidebar with tag chips; pinned documents stay at the top. Tags and pins travel with backups.
- **Sort** by recently edited, name, or recently created; the choice is remembered.
- **Bulk actions.** Select several documents to tag, pin, export as a .zip, or move to the trash at once.
- **Compare versions.** In Version history, compare any version with the current text line by line and take back individual changes, or restore the whole version. A document's ⋯ menu compares it with the open document, for example to merge two copies.
- **Link documents.** Type `[[` for a list of document names; `[[Name]]` or `[[Name|label]]` becomes a link in the preview that opens that document. Type `#` after the name to choose one of its headings: `[[Name#Heading]]` opens the document there, and `[[#Heading]]` points within the same document. A link to a name that does not exist yet has a dashed underline; click it to create that document. The status bar lists documents that link to the open one, and renaming a document offers to update links to it.

### Writing aids

- **Slash menu.** Type `/` at the start of a line to insert a heading, list, table, code block, formula, diagram, image, link, or today's date; keep typing to filter (Markdown syntax such as `/##` or `/table` works too).
- **Table of contents.** Type `/toc` on an empty line to insert a linked list of the document's headings (levels 1–3; a lone title is left out). Links use GitHub's anchors (`#my-heading`), so they work in the preview, in HTML exports, and on GitHub. After changing headings, run **Update table of contents** from the command menu to rebuild the list in place.
- **Tick tasks in the preview.** Click a task list checkbox in the preview to mark it done or open; the source changes with it, and ⌘/Ctrl Z undoes it.
- **Jump from the preview to the source.** Double-click any part of the preview to open that line in the editor.
- **Export to Word.** The Export menu writes a .docx with headings, lists, tables, code, links, callouts, real Word footnotes, local images, and diagrams as pictures (formulas keep their TeX source).
- **Text settings.** Choose the editor font (monospace, sans-serif, or serif), text size, and line width from the More menu; the choices are remembered.
- **Paste from anywhere.** Formatted text copied from web pages, Google Docs, Word, or Notion is pasted as Markdown: headings, emphasis, links, lists, tables, and code blocks. ⌘/Ctrl Shift V pastes plain text.
- **Tables without counting pipes.** In a table, Tab and Shift Tab move between cells and keep the columns aligned (wide CJK characters included); Tab in the last cell adds a row. Enter adds a row below, and Enter on an empty last row leaves the table. The command menu can also format a table and insert or delete rows and columns.
- **Know where you are.** The status bar counts words (each CJK character counts as one), characters, lines, and reading time, and counts the selection when there is one. Set a per-document word goal from the target icon.
- **Spell check.** Turn on the browser's own spell checker from the More menu or the command menu; it is off at first and the choice is remembered.
- **Large images are shrunk.** Pasted or dropped images over 1 MB (photos up to 30 MB) are resized and compressed before they are stored, which keeps backups and sync quick. Animated images are left alone, transparency is kept, and the setting in **Storage and backup** turns this off to keep originals up to 5 MB.
- **Typewriter scrolling** keeps the line you are writing in the middle of the editor. Turn it on from the More menu or the command menu.
- **On phones**, the formatting toolbar moves just above the on-screen keyboard while you type.

### Words, code, formulas, and diagrams

Use `$E=mc^2$` for inline math, `$$` for display math, and a `mermaid` fenced code block for diagrams. GitHub-style callouts (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), footnotes (`text[^1]` with `[^1]: note`), and YAML front matter (shown as a small field list) work as they do on GitHub. Syntax highlighting covers JavaScript, TypeScript, Python, Go, Java, Kotlin, Scala, Rust, C, C++, C#, Swift, Dart, PHP, Ruby, Perl, Lua, R, SQL, GraphQL, Bash, PowerShell, HTML/XML, CSS, SCSS, Less, JSON, YAML, TOML/INI, Dockerfile, Makefile, Nginx, diff, and Markdown; each language loads when first used.

Try the [extended Markdown sample](examples/extended-markdown.md). Raw HTML is disabled by default. Diagrams use restricted configuration and sanitized SVG; a rendering failure stays local to the affected diagram.

## Quick start

Requires **Node.js 24** and npm.

```bash
git clone https://github.com/honkinglin/MarkEdit.git
cd MarkEdit
npm ci
npm run dev
```

Open the local URL printed in your terminal. Use `npm run build` for a production build; static assets are written to `dist/`.

| Shortcut                           | Action                                     |
| ---------------------------------- | ------------------------------------------ |
| `⌘ / Ctrl + K`                     | Search commands and documents              |
| `⌘ / Ctrl + S`                     | Save the current document                  |
| `⌘ / Ctrl + B` / `I` / `E`         | Bold, italic, inline code                  |
| `⌘ / Ctrl + Shift + X`             | Strikethrough                              |
| `⌘ / Ctrl + Shift + 7` / `8` / `9` | Numbered, bulleted, task list              |
| `Esc`                              | Close the command menu or leave focus mode |

Markdown imports are limited to 1 MB. Workspace backups are limited to 50 MB and 1,000 documents, including trash, version history, and pasted images.

## React components

Embed the editor in your product or render Markdown with the standalone preview. Components do not depend on the workspace document store and do not take ownership of application persistence.

```tsx
import { useState } from 'react';
import { MarkdownEditor } from 'react-markedit';
import 'react-markedit/style.css';

export function WritingArea() {
  const [value, setValue] = useState('# Hello, MarkEdit');

  return <MarkdownEditor value={value} onChange={setValue} height={480} />;
}
```

**Controlled and uncontrolled state · Standalone preview · Read-only mode · Per-instance themes · Configurable toolbar · CodeMirror extensions · Image upload callback · Ref commands**

![React components: controlled editor, independent instance, and standalone preview](assets/react-components.png)

Install the React package:

```bash
npm install react-markedit react@^19 react-dom@^19
```

For local development, run the independent example, which installs the actual package tarball:

```bash
npm run example:setup
npm run example:dev
```

To use it in another React 19 application, install the generated `.benchmarks/react-markedit-<version>.tgz`.

Read the [API and integration guide](packages/editor/README.md) for state contracts, extension points, styles, and browser requirements. The host application supplies image uploads through `uploadImage`.

## Language support

The workspace UI supports **English and Simplified Chinese**. English is the default; use the language button in the top bar to switch languages. Your choice is saved in this browser and is not inferred from the browser's language. Switching languages only changes the interface—documents, imported content, and the English welcome example are not translated.

The workspace and reusable editor have typed English and Chinese catalogs. The React components accept an optional `locale` prop (`en` or `zh`), defaulting to English. See the [localization guide](project/LOCALIZATION.md) for catalog boundaries and persistence behavior.

## Engineering foundations

- **Clear boundaries:** the workspace owns document lifecycle, the editor owns editing transactions, and the preview owns rendering. Reusable components are packaged independently.
- **Explicit contracts:** strict TypeScript, React peer dependencies, ESM output, type declarations, and scoped styles.
- **On-demand extensions:** formulas, diagrams, and highlighting load separately. Large-document preview updates are coalesced while source editing responds independently.
- **Reproducible checks:** unit tests exercise storage, editing, safety, and component state; Playwright tests cover the workspace and an application consuming the actual tarball, and scan the main screens for WCAG 2.1 AA issues with axe in both themes.

The browser suite covers Chromium, Firefox, WebKit, and a mobile viewport. See the [validation record](project/VALIDATION.md) for environments and coverage limits, and the CI badge above for the latest remote result.

```bash
# Formatting, types, unit tests, application build, and package verification
npm run check

# Cross-browser user flows
npm run example:setup
npm run example:build
npx playwright install chromium firefox webkit
npm run test:e2e

# Performance measurements and artifact / dependency license reports
npm run benchmark
npm run release:report

# Production browser timing and initial bundle analysis
npm run benchmark:bundle -- current
npm run benchmark:browser -- current 4
```

See the [performance report](project/PERFORMANCE.md) for the 100 KB fixture, before/after measurements, and remaining main-thread limits.

## Roadmap and contributions

Ongoing work focuses on long-document responsiveness, bundle size, real input-method and mobile-device coverage, and package publication. Cloud sync and a built-in image upload service are not included. SSR framework integrations require separate validation.

Share reproducible bugs and use cases in [Issues](https://github.com/honkinglin/MarkEdit/issues), or follow the [contribution guide](CONTRIBUTING.md).

[Project status](project/STATUS.md) · [Architecture](project/ARCHITECTURE.md) · [Roadmap](project/ROADMAP.md) · [Release checklist](project/RELEASE.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © honkinglin and contributors. See [third-party notices](THIRD_PARTY_NOTICES.md) for dependency and font licenses.
