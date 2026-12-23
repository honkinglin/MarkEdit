import { MarkdownPreview as Preview } from '../../packages/editor/src/components/MarkdownPreview';
import type { Heading } from '../lib/headings';
import type { EditorLocale } from '../../packages/editor/src/i18n';
export function MarkdownPreview({
  value,
  onHeadings,
  locale,
  resolveImage,
  onToggleTask,
}: {
  value: string;
  onHeadings?: (headings: Heading[]) => void;
  locale?: EditorLocale;
  resolveImage?: (src: string) => string | undefined | Promise<string | undefined>;
  onToggleTask?: (line: number, checked: boolean) => void;
}) {
  return (
    <Preview
      value={value}
      headingPrefix=""
      onHeadings={onHeadings}
      locale={locale}
      resolveImage={resolveImage}
      onToggleTask={onToggleTask}
    />
  );
}
