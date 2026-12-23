import type { CSSProperties, Ref } from 'react';
import type { Extension } from '@codemirror/state';
import type { Heading } from './lib/headings';
import type { UploadImage } from './lib/insertions';
import type { EditorLocale } from './i18n';
export type EditorTheme = 'light' | 'dark';
export type EditorMode = 'edit' | 'split' | 'preview';
export type ToolbarItem =
  | 'bold'
  | 'italic'
  | 'strikethrough'
  | 'heading'
  | 'quote'
  | 'list'
  | 'orderedList'
  | 'taskList'
  | 'inlineCode'
  | 'link'
  | 'image'
  | 'code'
  | 'table';
export interface MarkdownEditorHandle {
  focus(): void;
  getValue(): string;
  /** Replaces the current selection. No-op in read-only mode. */
  insertText(text: string): void;
  jumpToLine(line: number): void;
  /** Opens the find panel; `replace` also shows the replace field (ignored when read-only). */
  openFind(replace?: boolean): void;
}
interface CommonEditorProps {
  locale?: EditorLocale;
  readOnly?: boolean;
  theme?: EditorTheme;
  mode?: EditorMode;
  toolbar?: boolean | readonly ToolbarItem[];
  extensions?: Extension[];
  uploadImage?: UploadImage;
  syncScroll?: boolean;
  height?: CSSProperties['height'];
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  ref?: Ref<MarkdownEditorHandle>;
}
/** Controlledness is fixed at mount. Use a new key to start a different document. */
export type MarkdownEditorProps = CommonEditorProps &
  (
    | { value: string; defaultValue?: never; onChange: (value: string) => void }
    | { value?: never; defaultValue?: string; onChange?: (value: string) => void }
  );
export interface MarkdownPreviewProps {
  value: string;
  locale?: EditorLocale;
  theme?: EditorTheme;
  className?: string;
  style?: CSSProperties;
  /** Defaults to a unique prefix per mounted preview. Use getHeadings(value, prefix) for a matching outline. */
  headingPrefix?: string;
  /** Receives headings from the committed preview without parsing Markdown again. */
  onHeadings?: (headings: Heading[]) => void;
  /**
   * Maps an image source to a displayable URL, for example a locally stored image path to a blob URL.
   * Return undefined to keep the original source. Keep the function stable to avoid re-rendering.
   */
  resolveImage?: (src: string) => string | undefined | Promise<string | undefined>;
  /**
   * Makes task list checkboxes clickable. Receives the source line (from 1) where the
   * task's list item starts and the wanted state; update `value` to show it.
   */
  onToggleTask?: (line: number, checked: boolean) => void;
}
