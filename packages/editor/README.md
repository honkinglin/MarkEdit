# react-markedit

A React 19 and TypeScript Markdown editor with a standalone preview. Built on CodeMirror 6, with GFM, KaTeX, Mermaid, and on-demand syntax highlighting. Independent of the workspace, IndexedDB, and localStorage.

The package uses the MIT license and ships ESM, TypeScript declarations, and CSS. A bundler with CSS and dynamic import support is required. Interactive components target browsers; SSR framework integrations have not been validated.

## Install

```bash
npm install react-markedit react@^19 react-dom@^19
```

Import `react-markedit/style.css` once in your application. For release status and version history, see [npm](https://www.npmjs.com/package/react-markedit) and [GitHub Releases](https://github.com/honkinglin/MarkEdit/releases).

## Build from source

From the repository root:

```bash
npm ci
npm run pack:lib
```

Install `.benchmarks/react-markedit-<version>.tgz` in another React 19 application, then import the styles explicitly:

```tsx
import { useState } from 'react';
import { MarkdownEditor } from 'react-markedit';
import 'react-markedit/style.css';

export function WritingArea() {
  const [value, setValue] = useState('# Hello');
  return <MarkdownEditor value={value} onChange={setValue} height={480} />;
}
```

Run `npm run example:setup` and `npm run example:dev` from the root for an independent consumer application. `npm run example:build` checks its types and production build. The example installs the tarball with its own dependency tree, without source aliases.

## MarkdownEditor

| Prop                 | Type / default                               | Description                                                                                                                     |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `value`              | `string`                                     | Controlled content; requires `onChange` and excludes `defaultValue`.                                                            |
| `defaultValue`       | `string` / `''`                              | Initial uncontrolled content, read only on mount.                                                                               |
| `onChange`           | `(value: string) => void`                    | Changes from editing, toolbar actions, or ref insertion. External prop updates do not trigger it.                               |
| `readOnly`           | `boolean` / `false`                          | Blocks editing, toolbar changes, ref insertion, and pending upload insertion. Selection, copying, and preview remain available. |
| `theme`              | `'light' \| 'dark'` / `'light'`              | Per-instance theme; switching preserves the editor and selection.                                                               |
| `locale`             | `'en' \| 'zh'` / `'en'`                      | Per-instance interface language for editor controls, dialogs, and preview messages.                                             |
| `mode`               | `'edit' \| 'split' \| 'preview'` / `'split'` | Hidden panes preserve editor state and undo history.                                                                            |
| `toolbar`            | `boolean \| readonly ToolbarItem[]` / `true` | Hide the toolbar or choose built-in items in their standard order.                                                              |
| `extensions`         | CodeMirror `Extension[]`                     | Trusted host extensions. Keep the array reference stable.                                                                       |
| `uploadImage`        | `(file: File) => Promise<string>`            | Upload pasted or dropped images and return an HTTP(S) URL.                                                                      |
| `syncScroll`         | `boolean` / `true`                           | Synchronize split panes by source line position.                                                                                |
| `height`             | CSS height / `480`                           | Numbers represent pixels; CSS strings are also accepted.                                                                        |
| `className`, `style` | React attributes                             | Applied to the component root. `style.height` can override `height`.                                                            |
| `ariaLabel`          | `string` / `'Markdown source'`               | Accessible source input name; use distinct labels for multiple instances.                                                       |
| `ref`                | `Ref<MarkdownEditorHandle>`                  | Imperative commands described below.                                                                                            |

`ToolbarItem`: `bold`, `italic`, `strikethrough`, `heading`, `quote`, `list`, `orderedList`, `taskList`, `inlineCode`, `link`, `image`, `code`, `table`. Bold, italic, strikethrough, inline code, quote, and list items also have keyboard shortcuts (⌘/Ctrl B, I, Shift X, E, Shift ., Shift 8/7/9) that toggle the Markdown markers. `uploadImage` may resolve to an http(s) URL or a plain relative path such as `assets/photo.png`.

### State contract

Controlled mode uses `value` as the source of truth. Update React state synchronously in `onChange`; persistence may be asynchronous. If the parent rejects a change, the editor restores `value`. External resets do not trigger `onChange`. Do not switch between controlled and uncontrolled modes within one mount.

In uncontrolled mode, later `defaultValue` changes do not reset content. Use a different React `key` when switching documents to reset content, selection, history, and pending uploads together. Theme, toolbar, and view changes do not recreate the editor. The component does not autosave; unmounting an uncontrolled instance discards its content.

For content over 30,000 characters, preview updates wait for a short pause in typing (120 ms, up to 500 ms for very long documents). Long documents are parsed and rendered in parts, so an edit only processes the part it touches. Source editing and `onChange` do not wait for the preview.

### Ref commands

```tsx
import { useRef } from 'react';
import { MarkdownEditor, type MarkdownEditorHandle } from 'react-markedit';

function Example() {
  const editor = useRef<MarkdownEditorHandle>(null);
  return (
    <>
      <button onClick={() => editor.current?.insertText('**hello**')}>Insert</button>
      <MarkdownEditor ref={editor} defaultValue="# First draft" />
    </>
  );
}
```

- `focus()`: focus the source input. Switch out of preview-only mode to make it visible.
- `getValue()`: read content from the latest React commit. Inside `onChange`, use its argument for the newest value.
- `insertText(text)`: replace the selection in an undoable transaction. Controlled parents must accept the change. No effect in read-only mode.
- `jumpToLine(line)`: jump to a one-based line and focus the source. Values are truncated and clamped; non-finite values are ignored.
- `openFind(replace?)`: open the find panel at the top of the source (also ⌘/Ctrl F; ⌥⌘/Ctrl Alt F opens it with the replace field). It shows the match count and toggles for case, whole word, and regular expressions. `replace` is ignored in read-only mode. Switch out of preview-only mode to make it visible.

### Images and extensions

The host owns upload authentication, networking, and storage. The package validates PNG/JPEG/GIF/WebP, a 5 MB size limit, and the returned URL. Without a callback, the editor suggests inserting an image URL. Upload errors appear locally. Unmounting or enabling read-only mode before completion prevents insertion; the host request is not automatically cancelled.

The default editor uses Markdown syntax support with list continuation and URL-paste handling. HTML tag completion and embedded HTML/CSS/JavaScript parsing are not loaded by default; hosts can supply additional language support through `extensions`. Preview syntax highlighting is unchanged.

CodeMirror extensions are trusted application code. Do not accept scripts from document authors. Ensure host extensions use one compatible instance of `@codemirror/state`.

## MarkdownPreview

```tsx
import { MarkdownPreview, getHeadings } from 'react-markedit';
const prefix = 'article-a-';
const headings = getHeadings('# Heading', prefix);
// headings[0].id matches the rendered heading ID.
<MarkdownPreview value="# Heading" headingPrefix={prefix} theme="light" />;
```

Required prop: `value: string`. Optional props: `locale`, `theme`, `className`, `style`, `headingPrefix`, `onHeadings`, `resolveImage`, and `onToggleTask`. `resolveImage(src)` may return a URL, a promise of one, or `undefined` to keep the source; use it to display locally stored images. Keep the function identity stable. By default, each preview generates its own prefix with React `useId`; hosts must keep custom prefixes unique. `getHeadings(value, prefix = '', locale = 'en')` returns `{ id, text, depth, line, slug }[]` without reading the DOM; `slug` is the GitHub-style anchor (`my-heading`), and in-document links to it (`[Jump](#my-heading)`) scroll the preview to that heading.

### Clickable tasks

Task list checkboxes are read-only by default. Pass `onToggleTask={(line, checked) => ...}` to make them clickable: it receives the source line (from 1) where the task's list item starts and the wanted state. Change `[ ]` or `[x]` in that line and pass the new `value`; the preview does not change by itself.

### Reuse the rendered outline

Pass `onHeadings={(headings) => ...}` to receive `{ id, text, depth, line, slug }[]` after the preview commits. This reuses heading metadata from the rendered document and avoids a second Markdown parse. It fires when preview content or its heading prefix changes, not when the callback identity alone changes. Inline callbacks may safely store the result in parent state. It is a client-side callback; `getHeadings` remains available for standalone and server-side extraction.

The workspace uses this callback and hides stale outlines while another document or preview revision is loading.

## Language

The package supports English (`en`) and Simplified Chinese (`zh`). `MarkdownEditor` and `MarkdownPreview` each accept a per-instance `locale` prop, defaulting to English. Accessible names, dialogs, notifications, preview errors, generated placeholders, and CodeMirror's search panel use that locale. Changing the UI language never translates document content.

## Styling and packaging

- Base and formula CSS selectors are scoped to `.markedit`; there are no page-level resets. KaTeX fonts retain standard font names and ship as separate assets.
- Customize `--bg`, `--text`, `--muted`, `--line`, and `--accent` under `.markedit`. Host global styles may still affect components; there is no Shadow DOM isolation.
- React and React DOM are peer dependencies. Other dependencies remain ESM imports, so final bundle size depends on the host bundler.
- KaTeX, Mermaid, and highlighting use dynamic imports. Formula CSS and fonts load with the math module. First use requires downloading assets; offline availability is not guaranteed.
- Production consumers may see large-chunk warnings. A small library entry does not represent the size of all dependencies.

## Safety and compatibility

Raw HTML is ignored. Math uses `trust: false` and expansion limits. Diagrams use strict mode, disable inline configuration, and sanitize SVG. Rendering failures affect individual blocks. External images are requested by the browser; hosts should define their own network privacy policy.

Nonstandard `flow`, `seq`, and `[TOC]` directives are not supported. Use Mermaid diagrams and `getHeadings` for an outline.

### Transitive math dependency

The editor renders formulas with KaTeX `^0.19.1`. Its math parser dependency, `micromark-extension-math`, also installs an older KaTeX for an HTML renderer that this editor does not call. That transitive version is flagged by [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7). Until upstream updates its range, npm consumers can add this override to their application package.json:

```json
{
  "overrides": {
    "micromark-extension-math": {
      "katex": "^0.19.1"
    }
  }
}
```

The workspace and independent example use this override. Overrides in a library package are not inherited by consumers; the application must declare it. Test your application after changing dependency resolutions.
