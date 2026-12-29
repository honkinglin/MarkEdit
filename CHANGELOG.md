# Changelog

## Unreleased — Workspace UI, local images, and exports

- Fixed: letters typed while the page was busy could disappear after a short pause. Applies to the package's `MarkdownEditor` too.
- Your own templates: documents in a `Templates` (or `模板`) folder appear in **New from template**, with `{{date}}`, `{{time}}`, and `{{title}}` filled in. **Save a copy as template** in the command menu makes one, and the new document can be named before it is created.
- Fixed: Back or Forward pressed while the app was still opening a document could be ignored, and that history entry lost.
- Rename a heading from the outline (F2 or the pencil) or with **Rename heading…** in the command menu, and the links to it follow: `[[Name#Heading]]` in every document, and `[[#Heading]]`, `#anchors`, and table of contents entries in the same one.
- Links to headings: `[[Name#Heading]]` opens a document at that heading and `[[#Heading]]` points within the same one, with headings offered after `#`. They count as backlinks, appear on the document map, and follow renames of the document. The address keeps the heading, so reload and Back return to it. Labels in tables (`[[Name\|label]]`) work too.
- Import a folder or .zip of notes (More menu, command menu, empty library, or drag and drop): Obsidian vaults, Notion exports, and MarkEdit exports keep their folders, images, front matter tags, and links between notes. What was found is shown before anything is added, and existing documents are not changed. Loaded only when used.
- Exporting selected documents as a .zip keeps their folders.
- Task list checkboxes in the preview can be clicked; the source is updated and undo works. The package's `MarkdownPreview` gains `onToggleTask`.
- Syntax highlighting for 25 more languages, among them Go, Java, Rust, C, C++, C#, Kotlin, Swift, PHP, Ruby, YAML, TOML, Dockerfile, and diff, each loaded when first used.
- Fixed: HTML exports and rich-text copies could show a task's earlier state after it was edited.
- Long documents: the preview is parsed and rendered in parts, so an edit only processes the part it touches. In a 1 MB document, the pauses of about a second after typing are now about 50 ms, and opening it takes about 1 s instead of 3 s (measured in Chromium on a laptop). This includes documents with footnotes; only definitions written inside lists or quotes, and headings inside footnotes, still need the whole document. The preview also follows sooner after a pause (about 0.4 s instead of 1.2 s at 1 MB). Applies to the package's `MarkdownPreview` too.
- Fixed: when another device saved a document while this one was syncing it, both versions were kept but the conflict was not announced, and the other version arrived only with the next sync.
- Fixed: dropping an outline section could do nothing when the page was busy.
- Markdown rendering is now a separate file, requested as soon as the app starts, so the editor no longer waits for it (initial JavaScript about 319 KB → 271 KB gzip). If it cannot load, the editor keeps working and the preview offers a retry; exports wait for it. Visit counting also loads after the app.
- `[[Name]]` links to documents that do not exist yet show with a dashed underline in the preview; clicking one creates the document, in the same folder, ready to write. Links in math, front matter, `[[1]](url)` citations, and `![[embeds]]` are left as written.
- HTML, PDF, and rich-text exports keep the text of links between documents instead of links that only work inside the app.
- Sharing the site's address shows a preview card with an image in chat apps and social networks.
- Large pasted or dropped images (over 1 MB) are resized and compressed before they are stored, with a notice showing the saving. Phone photos over 5 MB, which used to be rejected, now work up to 30 MB. Animated images are left alone, transparency is kept, and Storage and backup has a switch to keep originals. Loaded only when a large image is added.
- Spell check (More menu, command menu): turns on the browser's own checker in the editor; off by default and remembered.
- Security: DOMPurify 3.5.2 and Vite 7.3.8, clearing the advisories reported by `npm audit`.
- Table of contents: `/toc` inserts a nested list of links to the document's headings, and **Update table of contents** (command menu) rebuilds it after headings change. Headings now also answer to GitHub-style anchors (`#my-heading`, with `-1`, `-2` for repeats) in the preview and in HTML exports, so tables of contents and links copied from GitHub READMEs work. The package's `Heading` gains `slug`.
- Reorder sections from the outline: drag a heading, press Alt+↑/↓, or use its arrows (shown on touch screens) to move it with everything under it. Screen readers hear the move; focus stays on the section; undo works. The outline and the shared-link view now load when first used, keeping the initial bundle smaller than before.
- Present as slides (More menu, command menu): the open document full screen, split at `---` lines (or at level 1 and 2 headings), with keyboard, swipe, and full-screen controls, a slide counter, and a progress bar. A Slides template shows the format. Loaded only when used.
- Find and replace: a redesigned find bar at the top of the editor with a live match count ("2 of 7"), toggles for case, whole word, and regular expressions, and a collapsible replace row (⌘/Ctrl F, ⌥⌘/Ctrl Alt F, or the command menu, which also reaches it on phones). The package's `MarkdownEditorHandle` gains `openFind(replace?)`.
- Find and replace in all documents (⌘/Ctrl Shift F, More menu, command menu): matching lines grouped by document with highlights, click to open at that line, and Replace all, which first saves each changed document's text in Version history. `$1` and named groups work with regular expressions. Loaded only when opened.
- Templates (More menu, command menu, empty library): meeting notes, daily journal, project plan, weekly review, README, and blog post, in English and Chinese, with a live preview and today's date filled in. Loaded only when opened.
- The welcome document is now a short tour: the command menu, slash menu, rich paste, images, `[[links]]`, folders and tags, the document map, templates, history, backup and sync, and export.
- Folders: nested folders in the sidebar (collapse, rename, new document here, remove when empty), moving by menu, bulk bar, or drag and drop. Folders are stored on each document, kept in backups, and synced as Dropbox folders (moves in either direction follow; case-only differences are not moves).
- Document map (More menu, command menu): documents and their `[[links]]` as a graph with a deterministic force layout, zoom and pan, neighbour highlighting, and keyboard-operable nodes. Loaded only when opened.
- The command menu and slash commands load on first use (the command menu is preloaded when idle), and the Chinese interface strings load only when Chinese is chosen, keeping the initial bundle within budget.
- GitHub-style callouts (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`), with a Callout entry in the slash menu. Footnote headings and back links are translated, and footnote links scroll within the preview instead of changing the address.
- YAML front matter at the top of a document shows as a compact field list instead of a rule and a heading; source line numbers stay aligned.
- Export to Word (.docx): headings, emphasis, links, nested and task lists, tables with alignment, code blocks, quotes and callouts, Word footnotes, embedded local images, diagrams as pictures, and formulas as TeX. The exporter loads only when used (about 6.5 KB gzip).
- Slash menu: `/` at the start of a line inserts headings, lists, tables, code, math, diagrams, images, links, or the date, filtered by name or Markdown syntax. Completion menus now match the app's style.
- Double-clicking the preview opens the matching source line in the editor (switching from preview-only to split view, or to the editor on phones).
- Text settings (More menu): editor font, text size for the editor and preview, and line width; remembered with other preferences.
- Compare versions: Version history compares any version with the current text (line diff with context), and each change can be taken back on its own. A document's ⋯ menu compares it with the open document.
- Sync conflicts show a banner that opens the two versions side by side; keep parts of either, then move the extra copy to the trash.
- Sync code loads only once Dropbox is connected (about 3 KB less in the initial bundle).
- Fixed: storing a finished Dropbox sync briefly disabled the editor and the title, which could drop letters typed at that moment (in Firefox, everything until the editor was clicked again). Both now stay usable during sync.
- Typing while a sync pass, document switch, or other library action is running is no longer lost: it is applied once the action finishes (or saved to the document it was meant for), and a conflict is shown if the action changed the same text.
- Typing into the command menu right as it opens no longer gets erased (Enter could run the wrong command).
- On phones, labelled buttons in dialogs and banners (such as Back up now) are no longer squeezed into an icon-sized box.
- Optional Dropbox sync (App folder, PKCE, no server): documents sync as `.md` files and images under `/assets`, on load, after edits, on focus, and every minute. Conflicts keep both versions, pulled text replaces local text only with a snapshot kept, and sync pauses instead of trashing many documents whose files vanished at once. Enabled when the build has `VITE_DROPBOX_APP_KEY`.
- Single-row top bar: inline document title, save indicator, centred view switch, Export and More menus; removed the document heading and pane labels.
- Draggable, keyboard-operable split divider; outline panel starts collapsed; notices appear as transient toasts.
- Phones show one pane at a time with a drawer sidebar and a scrollable formatting toolbar.
- Fixed editor line numbers sitting one line below their text.
- Formatting shortcuts (⌘/Ctrl B, I, E, Shift X, Shift 7/8/9, Shift .) that toggle markers; new toolbar items for strikethrough, numbered and task lists, and inline code. Block formats apply to every selected line.
- Pasted and dropped images are stored in IndexedDB as `assets/<id>.<ext>` and shown in the preview; backups (format version 2) include them.
- Export menu: Markdown, Markdown with images (.zip), standalone HTML, PDF via print, copy as rich text, and copy Markdown.
- Package: `MarkdownPreview.resolveImage`, new `ToolbarItem` values, and relative paths accepted from `uploadImage`.
- Read-only share links: the document is deflate-compressed into the URL fragment, opened in a read-only view, and can be saved as a copy. Oversized and damaged links are rejected.
- Progressive web app: manifest and icons, a build-generated service worker (app shell precache, runtime caching of hashed chunks), an update banner, and an Install app action.
- The open document's id is kept in the address bar (`#/doc/<id>`): refresh, bookmarks, and Back/Forward return to the same document; unknown ids show a notice.
- The command menu (⌘/Ctrl K) also searches documents by title and content, with snippets, recent documents, and full arrow-key navigation.
- Stored images that no document or snapshot references are deleted once per session after a 7-day grace period.
- Open Markdown files (several at once) or drop them onto the page. In Chromium browsers opened files stay linked: ⌘/Ctrl S also writes the file, a chip shows when the file is behind, Save to file… links a new file, and reopening a file changed on disk reloads it while keeping the previous text in history.
- Storage and backup dialog: persistence status with a request to protect local data, storage usage, document and image counts, and the last backup time. The browser is asked once to keep data after the first save, create, or open.
- A dismissable reminder when no backup exists after a week of edits, or the last one is over two weeks old with changes since.
- Pasting formatted HTML (web pages, Google Docs, Word, Notion) inserts Markdown; ⌘/Ctrl Shift V and code blocks keep plain text. Multi-block pastes start on their own lines.
- Table editing: Tab/Shift Tab move between cells and realign columns (CJK-width aware), Tab in the last cell and Enter add rows, Enter on an empty last row leaves the table; command-menu actions format tables and insert or delete rows and columns.
- The outline highlights the section you are reading in the editor or the preview.
- Status bar: word count (CJK characters count individually), reading time, selection counts, and a per-document word goal with progress.
- Typewriter scrolling keeps the cursor line centred; the setting is remembered.
- Document tags with filter chips, pinned documents, and sorting by edit time, name, or creation time. Tags and pins are kept in backups; changing them does not count as an edit.
- Select mode in the sidebar: tag, pin, export (.zip), or trash several documents at once.
- `[[Name]]` / `[[Name|label]]` links between documents, completed after `[[` in the editor and opened from the preview.
- Backlinks: the status bar lists documents that link to the open one. Renaming a document offers to update `[[links]]` to it across the library (custom labels are kept; version history keeps the previous text).
- Accessibility: secondary text and line numbers meet WCAG AA contrast in both themes, preview task checkboxes are labelled, and an axe scan of the main screens and dialogs runs in the end-to-end tests.
- Long documents: the preview waits for a longer pause before re-rendering as documents grow (about 1.2 s at 1 MB), and word counts follow the preview instead of every keystroke. Typing latency in a 1 MB document dropped from about 48 ms to 16 ms per key.
- Phones: the formatting toolbar sits above the on-screen keyboard while typing, the page stays inside the visible area on iOS and Android, and tapping a format button no longer closes the keyboard.
- Smaller first load (about 10 KB less gzipped JavaScript): the preview parses GFM and math without bundling Markdown serializers, and the share, storage, and tag dialogs load on first use (precached, so they still open offline).
- Fixed: edits made in the last moment before closing or reloading the page could be lost while autosave was pending. Unsaved text is now kept synchronously and restored on the next visit (as a separate copy if the document changed elsewhere); the leave-page prompt only appears if it cannot be kept.
- Fixed: Safari could announce “a new version is available” on the very first visit, which also hid the backup reminder.

## 0.2.1 — react-markedit

- Fixed: letters typed into `MarkdownEditor` while the page was busy could disappear after a short pause. No API changes.
- Release notes: [releases/0.2.1.md](releases/0.2.1.md).

## 0.2.0 — react-markedit

- `MarkdownPreview`: `onToggleTask`, `resolveImage`, callouts, front matter, GitHub-style anchors (`Heading.slug`), 25 more highlighted languages, and long documents rendered in parts.
- `MarkdownEditor`: find and replace (`openFind` on the ref), formatting shortcuts, four new toolbar items, and relative paths from `uploadImage`.
- Both: `locale` (`en` or `zh`), with the `EditorLocale` type exported.
- Upgrade notes: [releases/0.2.0.md](releases/0.2.0.md).

## 0.1.0 — react-markedit initial package release

- Publishable package name `react-markedit`, English installation/API documentation, and public package metadata.
- Version-derived build artifacts, release manifests, license/file checks, and tested-artifact integrity enforcement.
- Tag-driven npm trusted publishing and GitHub Release workflow; first publish uses the maintainer’s local npm login.
- Documented the upstream math-parser KaTeX advisory and application-level override.

## Unreleased — Performance foundations

- Reuse committed preview headings through `MarkdownPreview.onHeadings`, avoiding duplicate workspace parsing.
- Load Markdown editing without eager embedded HTML/CSS/JavaScript parsers. Default HTML tag completion is removed; host extensions remain supported.
- Add production browser latency/long-task measurements and initial bundle module reports.
- Enforce a 320 KB initial gzip JavaScript budget in CI; record measured before/after results.
- Cover outline metadata, desktop list continuation, undo, simulated URL paste, and responsive outline navigation.

## Unreleased — English interface

- English defaults across the workspace, reusable editor, insertion dialogs, accessibility labels, errors, and consumer example.
- Centralized English message catalogs, localized counts, and new-document templates; existing content is preserved.
- English READMEs and refreshed screenshots.
- Case-insensitive command search and browser-language-independent defaults.
- Package verification now follows shared JS chunks.
- Added localization coverage; 53 unit tests and 28 browser tests pass.

## Unreleased — P5 发布准备

- 采用 MIT 许可，组件 tarball 包含许可证；增加 Vercel 静态演示配置。
- 修复命令菜单 Enter 执行后因默认按键行为再次打开的问题。

- GitHub Actions 校验流程：格式、类型、单元测试、工作台与组件包构建、独立 tarball 消费、跨浏览器 E2E。
- Chromium、Firefox、WebKit 与移动视口测试配置；中文保存/下载、备份往返、键盘对话框、公式图表、组件契约流程。
- 架构说明、贡献指南、发布检查表、版本记录与可提交的真实截图。
- 发布报告记录构建文件大小、tarball 摘要、消费包一致性和已解析生产依赖许可清单。

本版本未公开发布；阶段状态与已知限制见[开发路线图](project/ROADMAP.md)。

## 0.1.0 — 本地开发里程碑

### P4 · 可复用组件

React 19 编辑器/预览 API、受控与非受控、只读、扩展、ref 命令、样式作用域、独立消费示例。

### P3 · Markdown 扩展

KaTeX、Mermaid、语言高亮、滚动同步、插入面板、图片回调与长文性能记录。

### P2 · 个人工作台

IndexedDB 多文档、目录、版本快照、回收站、跨标签同步和备份恢复。

### P1 · 基础编辑

React/TypeScript/Vite、CodeMirror 6、GFM 预览、主题与视图切换、单草稿保存、Markdown 导入导出和 Prettier。
