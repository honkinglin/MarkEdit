// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { CompletionContext } from '@codemirror/autocomplete';
import type { Completion } from '@codemirror/autocomplete';
import { markdown } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { slashCompletions } from './slashCommands';

const views: EditorView[] = [];
afterEach(() => views.splice(0).forEach((view) => view.destroy()));

/** `|` marks the cursor. */
function complete(text: string) {
  const at = text.indexOf('|');
  const state = EditorState.create({
    doc: text.slice(0, at) + text.slice(at + 1),
    selection: { anchor: at },
    extensions: [markdown()],
  });
  ensureSyntaxTree(state, state.doc.length, 1000);
  const view = new EditorView({ state, parent: document.body });
  views.push(view);
  const result = slashCompletions(new CompletionContext(state, at, false));
  const pick = (label: string) => {
    const option = result!.options.find((entry) => entry.label === label)!;
    const run = option.apply as (v: EditorView, c: Completion, f: number, t: number) => void;
    run(view, option, result!.from, at);
    const { from, to } = view.state.selection.main;
    return { doc: view.state.doc.toString(), selected: view.state.sliceDoc(from, to), from };
  };
  return { result, pick };
}

describe('slash menu', () => {
  it('opens only at the start of a line, outside code', () => {
    expect(complete('/|').result?.options.length).toBeGreaterThan(10);
    expect(complete('  /ta|').result).not.toBeNull();
    expect(complete('see a/|').result).toBeNull();
    expect(complete('https://example.com/|').result).toBeNull();
    expect(complete('```\n/|\n```').result).toBeNull();
  });

  it('filters by name and by keywords such as Markdown syntax', () => {
    const labels = (text: string) => complete(text).result?.options.map((option) => option.label);
    expect(labels('/tab|')).toEqual(['Table', 'Table of contents']);
    expect(labels('/h2|')).toEqual(['Heading 2']);
    expect(labels('/mermaid|')).toEqual(['Mermaid diagram']);
    expect(labels('/warn|')).toEqual(['Callout']);
    // Names starting with the query come before other matches.
    expect(labels('/l|')?.slice(0, 2)).toEqual(['Link', 'Bulleted list']);
    expect(complete('/zzz|').result).toBeNull();
  });

  it('replaces the command with the block and places the cursor', () => {
    expect(complete('Intro\n/h|').pick('Heading 2')).toMatchObject({ doc: 'Intro\n## ' });
    const code = complete('/code|').pick('Code block');
    expect(code.doc).toBe('```\n\n```');
    expect(code.from).toBe(3);
    // Placeholders are selected so typing replaces them.
    expect(complete('/table|').pick('Table')).toMatchObject({
      doc: '| Column 1 | Column 2 |\n| --- | --- |\n|  |  |',
      selected: 'Column 1',
    });
    expect(complete('/img|').pick('Image').selected).toBe('https://');
  });

  it('builds a table of contents from the document', () => {
    expect(complete('# Doc\n\n/toc|\n\n## One\n### Two').pick('Table of contents').doc).toBe(
      '# Doc\n\n- [One](#one)\n  - [Two](#two)\n\n## One\n### Two',
    );
    expect(complete('/目录|').pick('Table of contents').doc).toBe('- ');
  });
});
