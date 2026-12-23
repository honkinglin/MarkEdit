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
  linkDocuments,
  linksTo,
  newDocumentName,
  renameLinks,
} from './docLinks';

const docs = [
  { id: 'a1', name: 'Roadmap.md', deletedAt: null },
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
