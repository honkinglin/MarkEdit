// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import {
  CompletionContext,
  autocompletion,
  completionStatus,
  currentCompletions,
  startCompletion,
} from '@codemirror/autocomplete';
import { writingExtensions } from './editorExtensions';
import type { Completion } from '@codemirror/autocomplete';
import {
  documentLinkCompletions,
  findHeading,
  headingNames,
  linkDocuments,
  linksTo,
  newDocumentName,
  renameLinks,
} from './docLinks';

const docs = [
  { id: 'a1', name: 'Roadmap.md', deletedAt: null, content: '# Goals\n## Next steps' },
  { id: 'b2', name: 'Meeting notes.md', deletedAt: null },
  { id: 'c3', name: 'Old.md', deletedAt: 5 },
];

describe('linkDocuments', () => {
  it('links known names, with labels, ignoring case and the extension', () => {
    expect(linkDocuments('See [[roadmap]] and [[Meeting notes.md|the notes]].', docs)).toBe(
      'See [roadmap](#/doc/a1) and [the notes](#/doc/b2).',
    );
  });

  it('leaves unknown, trashed, and code-span links alone and keeps the line count', () => {
    const source = '[[Nope]] [[Old]] `[[Roadmap]]`\n```\n[[Roadmap]]\n```\n[[Roadmap]]';
    const linked = linkDocuments(source, docs);
    expect(linked).toBe(
      '[[Nope]] [[Old]] `[[Roadmap]]`\n```\n[[Roadmap]]\n```\n[Roadmap](#/doc/a1)',
    );
    expect(linked.split('\n')).toHaveLength(source.split('\n').length);
  });
});

describe('links to headings', () => {
  const library = [...docs, { id: 'd4', name: 'C# tips.md', deletedAt: null }];
  const link = (source: string) => linkDocuments(source, library, (name) => `New ${name}`);

  it('point at the heading, in another document or this one', () => {
    expect(link('[[Roadmap#Next steps (v2)]] [[roadmap.md#Goals|goals]]')).toBe(
      '[Roadmap › Next steps (v2)](#/doc/a1/Next%20steps%20%28v2%29) [goals](#/doc/a1/Goals)',
    );
    expect(link('[[#Next steps!]] and [[#Goals|above]]')).toBe(
      '[Next steps!](#next-steps) and [above](#goals)',
    );
  });
  it('prefer a document whose name contains #', () => {
    expect(link('[[C# tips]] [[C# tips#Async]]')).toBe(
      '[C# tips](#/doc/d4) [C# tips › Async](#/doc/d4/Async)',
    );
    expect(newDocumentName(/\((\S+)/.exec(link('[[F# notes]]'))![1])).toBe('F# notes');
    expect(newDocumentName(/\((\S+)/.exec(link('[[Ideas#Later]]'))![1])).toBe('Ideas');
  });
  it('take labels in tables, where the bar is escaped', () => {
    expect(link('| [[Roadmap\\|plan]] |')).toBe('| [plan](#/doc/a1) |');
    expect(renameLinks('| [[Roadmap#A\\|plan]] |', 'Roadmap.md', 'Plan.md').text).toBe(
      '| [[Plan#A\\|plan]] |',
    );
  });
  it('count as links to the document and survive renaming', () => {
    expect(linksTo('[[Roadmap#Goals]]', 'Roadmap.md')).toBe(true);
    expect(linksTo('[[#Roadmap]]', 'Roadmap.md')).toBe(false);
    expect(renameLinks('[[roadmap#Goals]] [[#Goals]]', 'Roadmap.md', 'Plan.md')).toEqual({
      text: '[[Plan#Goals]] [[#Goals]]',
      count: 1,
    });
  });
  it('find headings by text or anchor, and the last of nested ones', () => {
    const headings = [{ slug: 'goals' }, { slug: 'next-steps' }];
    expect(findHeading(headings, 'Next steps')?.slug).toBe('next-steps');
    expect(findHeading(headings, 'next-steps')?.slug).toBe('next-steps');
    expect(findHeading(headings, 'Goals#Next steps')?.slug).toBe('next-steps');
    expect(findHeading(headings, 'Gone')).toBeUndefined();
  });
  it('lists heading names without formatting, code, or front matter', () => {
    expect(
      headingNames(
        '---\na: 1\n# no\n---\n# **Big** `idea` ##\n```sh\n# comment\n```\n## See [docs](x)\n#tag\n# Big idea',
      ),
    ).toEqual(['Big idea', 'See docs']);
  });
});

describe('links to documents that do not exist yet', () => {
  const link = (source: string) => linkDocuments(source, docs, (name) => `Create "${name}"`);

  it('become links that carry the name and a hint', () => {
    expect(link('[[Next steps.md|later]] [[Roadmap]]')).toBe(
      '[later](#/new/Next%20steps "Create \\"Next steps\\"") [Roadmap](#/doc/a1)',
    );
    const href = /\]\((\S+) /.exec(link('[[Plan (v2) 中文]]'))![1];
    expect(href).not.toMatch(/[()]/);
    expect(newDocumentName(href)).toBe('Plan (v2) 中文');
    expect(link('[[Old]]')).toContain('#/new/Old');
  });

  it('leaves code, math, front matter, citations, and embeds alone', () => {
    for (const source of [
      '`[[Nope]]`',
      '$[[a]]$ and $$[[b]]$$',
      '$$\n[[a]]\n$$',
      '---\ntags: [[a]]\n---\ntext',
      '[[1]](https://example.com)',
      '![[photo.png]] \\[[x]]',
      '[[ ]]',
    ])
      expect(link(source)).toBe(source);
    expect(link('---\na: 1\n---\n[[New]]')).toMatch(/^---\na: 1\n---\n\[New\]\(#\/new\/New /);
  });

  it('reads names only from its own links', () => {
    expect(newDocumentName('#/doc/a1')).toBeNull();
    expect(newDocumentName('#/new/%E0%A4%A')).toBeNull();
    expect(newDocumentName('#/new/')).toBeNull();
    expect(newDocumentName(null)).toBeNull();
  });
});

describe('documentLinkCompletions', () => {
  const views: EditorView[] = [];
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  function complete(doc: string) {
    const state = EditorState.create({ doc, selection: { anchor: doc.indexOf('|') } });
    const clean = state.update({
      changes: { from: doc.indexOf('|'), to: doc.indexOf('|') + 1 },
    }).state;
    const view = new EditorView({ state: clean, parent: document.body });
    views.push(view);
    const result = documentLinkCompletions(() => docs)(
      new CompletionContext(clean, clean.selection.main.head, true),
    );
    return { view, result };
  }
  function apply(view: EditorView, option: Completion, from: number) {
    const run = option.apply as (v: EditorView, c: Completion, f: number, t: number) => void;
    run(view, option, from, view.state.selection.main.head);
  }

  it('offers open documents after [[ and closes the link', () => {
    const { view, result } = complete('See [[Ro|');
    expect(result?.options.map((option) => option.label)).toEqual(['Roadmap', 'Meeting notes']);
    apply(view, result!.options[0], result!.from);
    expect(view.state.doc.toString()).toBe('See [[Roadmap]]');
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it('does not add a second ]] when brackets were auto-closed', () => {
    const { view, result } = complete('[[|]] after');
    apply(view, result!.options[1], result!.from);
    expect(view.state.doc.toString()).toBe('[[Meeting notes]] after');
    expect(view.state.selection.main.head).toBe('[[Meeting notes]]'.length);
  });

  it('shows completions through the editor extensions', async () => {
    const view = new EditorView({
      state: EditorState.create({
        doc: 'See [[ro',
        selection: { anchor: 8 },
        extensions: [
          autocompletion(),
          writingExtensions({
            typewriter: false,
            onCursor() {},
            view: { current: null },
            documents: () => docs,
          }),
        ],
      }),
      parent: document.body,
    });
    views.push(view);
    startCompletion(view);
    await expect.poll(() => completionStatus(view.state)).toBe('active');
    expect(currentCompletions(view.state)[0].label).toBe('Roadmap');
  });

  it('offers headings after #, of that document or this one', () => {
    const other = complete('See [[roadmap#ne|');
    expect(other.result?.options.map((option) => option.label)).toEqual(['Goals', 'Next steps']);
    apply(other.view, other.result!.options[1], other.result!.from);
    expect(other.view.state.doc.toString()).toBe('See [[roadmap#Next steps]]');
    const own = complete('# Intro\n\n[[#|]]');
    expect(own.result?.options.map((option) => option.label)).toEqual(['Intro']);
    // Not a known name: keep offering documents.
    expect(complete('[[C#|').result?.options).toHaveLength(2);
  });

  it('stays quiet outside a link', () => {
    expect(complete('plain [text|').result).toBeNull();
  });
});

describe('renaming', () => {
  it('finds links to a name, ignoring case, extension, and code', () => {
    expect(linksTo('See [[roadmap.md]]', 'Roadmap.md')).toBe(true);
    expect(linksTo('`[[Roadmap]]` and [[Other]]', 'Roadmap.md')).toBe(false);
  });

  it('points links at the new name, keeping labels and code as written', () => {
    const source = '[[Roadmap]], [[roadmap.md|the plan]]\n```\n[[Roadmap]]\n```\n[[Road]]';
    expect(renameLinks(source, 'Roadmap.md', 'Plan 2027.md')).toEqual({
      text: '[[Plan 2027]], [[Plan 2027|the plan]]\n```\n[[Roadmap]]\n```\n[[Road]]',
      count: 2,
    });
  });
});
