/**
 * Parse-only versions of remark-gfm and remark-math. The preview never turns a
 * tree back into Markdown, so the serializer extensions those plugins also
 * register (and the code they pull in) stay out of the bundle.
 */
import type { Processor } from 'unified';
import { gfm } from 'micromark-extension-gfm';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { math } from 'micromark-extension-math';
import { mathFromMarkdown } from 'mdast-util-math';
import type { Extension as MicromarkExtension } from 'micromark-util-types';
import type { Extension as FromMarkdownExtension } from 'mdast-util-from-markdown';

function addSyntax(
  processor: Processor,
  syntax: MicromarkExtension,
  tree: FromMarkdownExtension | FromMarkdownExtension[],
) {
  const data = processor.data() as {
    micromarkExtensions?: MicromarkExtension[];
    fromMarkdownExtensions?: (FromMarkdownExtension | FromMarkdownExtension[])[];
  };
  (data.micromarkExtensions ??= []).push(syntax);
  (data.fromMarkdownExtensions ??= []).push(tree);
}

/** GitHub Flavored Markdown: tables, task lists, strikethrough, autolinks, footnotes. */
export function remarkGfmParse(this: Processor) {
  addSyntax(this, gfm(), gfmFromMarkdown());
}

/** `$inline$` and `$$display$$` math. */
export function remarkMathParse(this: Processor) {
  addSyntax(this, math(), mathFromMarkdown());
}
