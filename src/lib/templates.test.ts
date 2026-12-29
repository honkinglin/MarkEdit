import { describe, expect, it } from 'vitest';
import { fillTemplate, isoDate, ownTemplates, templates } from './templates';
import { splitSlides } from './slides';
import { splitFrontMatter } from '../../packages/editor/src/lib/frontMatter';

describe('templates', () => {
  it('formats dates in local time', () => {
    expect(isoDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('offers the same templates in both languages', () => {
    const ids = (locale: 'en' | 'zh') => templates(locale).map((template) => template.id);
    expect(ids('zh')).toEqual(ids('en'));
    for (const locale of ['en', 'zh'] as const)
      for (const template of templates(locale)) {
        expect(template.title).not.toBe('');
        expect(template.description).not.toBe('');
        const content = template.content('2026-12-15');
        expect(content.endsWith('\n')).toBe(true);
        expect(template.name('2026-12-15')).not.toMatch(/[\\/:*?"<>|]/);
      }
  });

  it('fills in the date', () => {
    const [meeting] = templates('en');
    expect(meeting.name('2026-12-15')).toBe('Meeting 2026-12-15');
    expect(meeting.content('2026-12-15')).toContain('- **Date:** 2026-12-15');
  });

  it('gives the blog post valid front matter', () => {
    for (const locale of ['en', 'zh'] as const) {
      const post = templates(locale).find((template) => template.id === 'post')!;
      const { frontMatter } = splitFrontMatter(post.content('2026-12-15'));
      expect(frontMatter?.fields).toContainEqual(['date', '2026-12-15']);
    }
  });

  it('splits the slides template into slides', () => {
    for (const locale of ['en', 'zh'] as const) {
      const deck = templates(locale).find((template) => template.id === 'slides')!;
      expect(splitSlides(deck.content('2026-12-15'))).toHaveLength(4);
    }
  });
});

describe('own templates', () => {
  const doc = (name: string, folder?: string, deletedAt: number | null = null) => ({
    id: name,
    name,
    folder,
    content: '',
    deletedAt,
  });
  it('are the documents in a top-level templates folder, in either language', () => {
    const found = ownTemplates([
      doc('Standup 10.md', 'templates'),
      doc('Standup 2.md', 'Templates'),
      doc('周报.md', '模板/工作'),
      doc('Gone.md', 'Templates', 1),
      doc('Nested.md', 'Work/Templates'),
      doc('Similar.md', 'Templates old'),
      doc('Plain.md'),
    ]);
    expect(found.map(({ title, group }) => [title, group])).toEqual([
      ['Standup 2', ''],
      ['Standup 10', ''],
      ['周报', '工作'],
    ]);
  });
  it('fill in placeholders and leave other braces alone', () => {
    const now = new Date(2026, 0, 5, 9, 7, 3);
    expect(fillTemplate('{{date}} {{ Time }} {{title}}', now, '$& plan')).toBe(
      '2026-01-05 09:07 $& plan',
    );
    expect(fillTemplate('{{date:DD.MM.YY}} {{time:HH:mm:ss}} {{date:YYYY年MM月}}', now)).toBe(
      '05.01.26 09:07:03 2026年01月',
    );
    expect(fillTemplate('{{title}} {{name}} {date} {{}}', now)).toBe(
      '{{title}} {{name}} {date} {{}}',
    );
  });
});
