import { describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { applyFormat, orderedListFormat, prefixFormat } from './formatting';
import type { Format } from './formatting';

const bold: Format = { kind: 'inline', before: '**', after: '**', placeholder: 'bold' };
const italic: Format = { kind: 'inline', before: '*', after: '*', placeholder: 'italic' };
const bullet: Format = {
  ...prefixFormat('- ', 'item'),
  pattern: /^[-*+] (?!\[[ xX]\] )/,
};

function run(doc: string, from: number, to: number, format: Format) {
  const state = EditorState.create({ doc, selection: EditorSelection.single(from, to) });
  const next = state.update(applyFormat(state, format)).state;
  const range = next.selection.main;
  return { doc: next.doc.toString(), selected: next.sliceDoc(range.from, range.to) };
}

describe('inline formatting', () => {
  it('wraps the selection and keeps it selected', () => {
    expect(run('hello world', 0, 5, bold)).toEqual({ doc: '**hello** world', selected: 'hello' });
  });
  it('inserts a selected placeholder for an empty selection', () => {
    expect(run('', 0, 0, bold)).toEqual({ doc: '**bold**', selected: 'bold' });
  });
  it('unwraps already formatted text', () => {
    expect(run('**hello** world', 2, 7, bold)).toEqual({ doc: 'hello world', selected: 'hello' });
  });
  it('keeps surrounding whitespace outside the markers', () => {
    expect(run('a hello b', 1, 8, bold).doc).toBe('a **hello** b');
  });
  it('does not treat bold markers as italic markers', () => {
    expect(run('**hello**', 2, 7, italic).doc).toBe('***hello***');
  });
});

describe('block formatting', () => {
  it('prefixes every selected line', () => {
    expect(run('one\ntwo', 0, 7, bullet).doc).toBe('- one\n- two');
  });
  it('removes the prefix when every line has it', () => {
    expect(run('- one\n- two', 0, 11, bullet).doc).toBe('one\ntwo');
  });
  it('numbers ordered list items', () => {
    expect(run('one\n\ntwo', 0, 8, orderedListFormat('item')).doc).toBe('1. one\n\n2. two');
  });
  it('replaces another list marker instead of stacking', () => {
    expect(run('1. one', 0, 0, bullet).doc).toBe('- one');
    expect(run('- [ ] task', 0, 0, bullet).doc).toBe('- task');
  });
  it('fills an empty line with a selected placeholder', () => {
    expect(run('', 0, 0, prefixFormat('## ', 'Heading'))).toEqual({
      doc: '## Heading',
      selected: 'Heading',
    });
  });
});
