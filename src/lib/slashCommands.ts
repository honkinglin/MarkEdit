/**
 * The slash menu: typing `/` at the start of a line offers blocks to insert
 * (headings, lists, tables, code, math, diagrams…), filtered as you type. Only
 * at the start of a line and outside code, so paths and URLs never open it.
 */
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorView } from '@codemirror/view';
import { messages } from '../i18n';
import { tableOfContents } from './toc';

/** Where the cursor goes in a template; a second marker selects the text between them. */
const CURSOR = '\u0000';

interface SlashCommand {
  label: () => string;
  /** The Markdown it writes, shown beside the name. */
  syntax: string;
  /** Extra words to match, e.g. English names and Markdown syntax. */
  keywords: string;
  /** Receives the document's text, for blocks built from it. */
  template: (document: string) => string;
}

const today = () => {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const slashCommands: SlashCommand[] = [
  {
    label: () => messages.slashHeading(1),
    syntax: '#',
    keywords: 'h1 heading title #',
    template: () => `# ${CURSOR}`,
  },
  {
    label: () => messages.slashHeading(2),
    syntax: '##',
    keywords: 'h2 heading subtitle ##',
    template: () => `## ${CURSOR}`,
  },
  {
    label: () => messages.slashHeading(3),
    syntax: '###',
    keywords: 'h3 heading ###',
    template: () => `### ${CURSOR}`,
  },
  {
    label: () => messages.slashBulletList,
    syntax: '-',
    keywords: 'bullet list ul unordered -',
    template: () => `- ${CURSOR}`,
  },
  {
    label: () => messages.slashNumberedList,
    syntax: '1.',
    keywords: 'numbered list ol ordered 1.',
    template: () => `1. ${CURSOR}`,
  },
  {
    label: () => messages.slashTaskList,
    syntax: '- [ ]',
    keywords: 'task todo checkbox check [ ]',
    template: () => `- [ ] ${CURSOR}`,
  },
  {
    label: () => messages.slashQuote,
    syntax: '>',
    keywords: 'quote blockquote >',
    template: () => `> ${CURSOR}`,
  },
  {
    label: () => messages.slashCallout,
    syntax: '> [!NOTE]',
    keywords: 'callout alert note tip warning caution admonition 提示 注意 警告',
    template: () => `> [!NOTE]\n> ${CURSOR}`,
  },
  {
    label: () => messages.slashCodeBlock,
    syntax: '```',
    keywords: 'code block fence ```',
    template: () => `\`\`\`${CURSOR}\n\n\`\`\``,
  },
  {
    label: () => messages.slashTable,
    syntax: '| |',
    keywords: 'table grid |',
    template: () =>
      `| ${CURSOR}${messages.slashColumn(1)}${CURSOR} | ${messages.slashColumn(2)} |\n| --- | --- |\n|  |  |`,
  },
  {
    label: () => messages.slashDivider,
    syntax: '---',
    keywords: 'divider rule hr line ---',
    template: () => `---\n${CURSOR}`,
  },
  {
    label: () => messages.slashMath,
    syntax: '$$',
    keywords: 'math formula equation latex katex $$',
    template: () => `$$\n${CURSOR}\n$$`,
  },
  {
    label: () => messages.slashDiagram,
    syntax: 'mermaid',
    keywords: 'diagram mermaid flowchart chart',
    template: () => `\`\`\`mermaid\nflowchart LR\n  A[${CURSOR}Start${CURSOR}] --> B[End]\n\`\`\``,
  },
  {
    label: () => messages.slashImage,
    syntax: '![]()',
    keywords: 'image picture photo img ![]',
    template: () => `![${messages.slashImageAlt}](${CURSOR}https://${CURSOR})`,
  },
  {
    label: () => messages.slashLink,
    syntax: '[]()',
    keywords: 'link url href []()',
    template: () => `[${CURSOR}${messages.slashLinkText}${CURSOR}](https://)`,
  },
  {
    label: () => messages.slashToc,
    syntax: '[TOC]',
    keywords: 'toc table contents outline index 目录',
    template: (document) => `${tableOfContents(document) || '- '}${CURSOR}`,
  },
  {
    label: () => messages.slashDate,
    syntax: '',
    keywords: 'date today time',
    template: () => `${today()}${CURSOR}`,
  },
];

/** Inserts a template in place of `from`–`to`, placing or selecting at its markers. */
export function insertTemplate(view: EditorView, template: string, from: number, to: number) {
  const first = template.indexOf(CURSOR);
  const second = template.indexOf(CURSOR, first + 1);
  const insert = template.replaceAll(CURSOR, '');
  const anchor = from + (first < 0 ? insert.length : first);
  const head = second < 0 ? anchor : from + second - 1;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor, head },
    scrollIntoView: true,
    userEvent: 'input.complete',
  });
}

const inCode = (context: CompletionContext) => {
  for (
    let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(
      context.state,
    ).resolveInner(context.pos, -1);
    node;
    node = node.parent
  )
    if (/^(FencedCode|CodeBlock|InlineCode|CodeText)$/.test(node.name)) return true;
  return false;
};

export function slashCompletions(context: CompletionContext): CompletionResult | null {
  const before = context.matchBefore(/^\s*\/[^\s/]*$/);
  if (!before || inCode(context)) return null;
  const slash = before.from + before.text.indexOf('/');
  const query = before.text.slice(before.text.indexOf('/') + 1).toLocaleLowerCase();
  // Names that start with the query first, then any word that does, then any match.
  const rank = (command: SlashCommand) => {
    const label = command.label().toLocaleLowerCase();
    const words = `${label} ${command.keywords}`.toLocaleLowerCase();
    if (label.startsWith(query)) return 0;
    if (words.split(/\s+/).some((word) => word.startsWith(query))) return 1;
    return words.includes(query) ? 2 : -1;
  };
  const options: Completion[] = slashCommands
    .map((command, index) => ({ command, index, rank: rank(command) }))
    .filter((entry) => entry.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ command }) => ({
      label: command.label(),
      detail: command.syntax,
      apply: (view: EditorView, _completion: Completion, _from: number, to: number) =>
        insertTemplate(view, command.template(view.state.doc.toString()), slash, to),
    }));
  if (!options.length) return null;
  // Options are filtered here (labels and keywords), so CodeMirror shows them as given.
  return { from: slash, options, filter: false };
}
