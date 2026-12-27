import { describe, expect, it } from 'vitest';
import { collectFiles, planImport, prepareImport } from './importNotes';
import { createZip } from './zip';

const encoder = new TextEncoder();
const archive = (files: Record<string, string>, name = 'Export.zip') =>
  new File(
    [
      createZip(
        Object.entries(files).map(([path, text]) => ({ name: path, data: encoder.encode(text) })),
      ),
    ],
    name,
  );

async function importAll(files: Record<string, string>, existing: string[] = [], folder = '') {
  const plan = await planImport([archive(files)], { existing });
  let count = 0;
  const { documents, failedImages } = await prepareImport(plan, {
    folder,
    storeImage: async (image) => {
      if ((await image.text()) === 'bad') throw new Error('No');
      count += 1;
      return `assets/${count}.${image.type.split('/')[1]}`;
    },
  });
  const text = Object.fromEntries(documents.map((doc) => [doc.name, doc.content]));
  return { plan, documents, failedImages, text };
}

describe('collecting files', () => {
  it('uses a single top folder as the name and leaves out settings and system files', async () => {
    const { name, files } = await collectFiles([
      archive({
        'Vault/a.md': '',
        'Vault/.obsidian/app.json': '',
        '__MACOSX/Vault/._a.md': '',
        'Vault/sub/b.md': '',
      }),
    ]);
    expect(name).toBe('Vault');
    expect(files.map((file) => file.path)).toEqual(['a.md', 'sub/b.md']);
  });
  it('opens the archive inside a Notion export', async () => {
    const id = '0123456789abcdef0123456789abcdef';
    const inner = createZip([{ name: `Plan ${id}.md`, data: encoder.encode('# Plan') }]);
    const outer = createZip([{ name: 'Export-Part-1.zip', data: inner }]);
    const plan = await planImport([new File([outer], 'Notion.zip')]);
    expect(plan.name).toBe('Notion');
    expect(plan.notes.map((note) => note.name)).toEqual(['Plan.md']);
  });
  it('walks dropped folders, which browsers list in batches', async () => {
    const file = (name: string, text: string) => ({
      name,
      isFile: true,
      isDirectory: false,
      file: (done: (file: File) => void) => done(new File([text], name)),
    });
    const folder = (name: string, children: unknown[]) => ({
      name,
      isFile: false,
      isDirectory: true,
      createReader: () => {
        const rest = [...children];
        return { readEntries: (done: (batch: unknown[]) => void) => done(rest.splice(0, 1)) };
      },
    });
    const dropped = folder('Notes', [
      file('a.md', '# A'),
      folder('.git', [file('config', '')]),
      folder('Work', [file('b.md', '# B')]),
    ]);
    const { name, files } = await collectFiles([dropped as unknown as FileSystemEntry]);
    expect(name).toBe('Notes');
    expect(files.map((entry) => entry.path)).toEqual(['a.md', 'Work/b.md']);
  });
  it('explains what is wrong with the source', async () => {
    await expect(planImport([archive({ 'a.pdf': '' })])).rejects.toMatchObject({ reason: 'empty' });
    await expect(planImport([new File(['no'], 'a.zip')])).rejects.toMatchObject({
      reason: 'archive',
    });
  });
});

describe('importing notes', () => {
  it('keeps folders and front matter tags, inside the chosen folder', async () => {
    const { documents, plan } = await importAll(
      {
        'a.md': '---\ntags: [work, "q3"]\n---\n# A',
        'Deep/Er/b.md': '---\ntags:\n  - home\n---\n',
        'other.pdf': 'x',
      },
      [],
      'Imported',
    );
    expect(documents.map(({ name, folder, tags }) => [name, folder, tags])).toEqual([
      ['a.md', 'Imported', ['work', 'q3']],
      ['b.md', 'Imported/Deep/Er', ['home']],
    ]);
    expect(plan).toMatchObject({ name: 'Export', folders: 1, ignored: 1, missing: 0 });
  });
  it('stores images once and points every way of writing them at the copy', async () => {
    const { text, plan } = await importAll({
      'notes/a.md': [
        '---',
        'title: A',
        '---',
        '![one](../img/my%20cat.png "Cat") and ![two](<../img/my cat.png>)',
        '![[my cat.png|300]]',
        '',
        '<img src="../img/my cat.png" alt="sized" style="zoom:50%;" />',
        '',
        '[![linked](/img/my%20cat.png)](https://example.com)',
        '',
        '![ref][cat]',
        '',
        '[cat]: ../img/my%20cat.png',
        '',
        '`![code](../img/my%20cat.png)` ![web](https://example.com/x.png) ![gone](gone.png)',
      ].join('\n'),
      'img/my cat.png': 'cat',
      'img/unused.png': 'x',
    });
    expect(text['a.md'].split('\n')).toEqual([
      '---',
      'title: A',
      '---',
      '![one](assets/1.png "Cat") and ![two](assets/1.png)',
      '![my cat](assets/1.png)',
      '',
      '![sized](assets/1.png)',
      '',
      '[![linked](assets/1.png)](https://example.com)',
      '',
      '![ref][cat]',
      '',
      '[cat]: assets/1.png',
      '',
      '`![code](../img/my%20cat.png)` ![web](https://example.com/x.png) ![gone](gone.png)',
    ]);
    expect(plan).toMatchObject({ missing: 1, ignored: 1 });
    expect(plan.images).toHaveLength(1);
  });
  it('turns links between notes into [[links]]', async () => {
    const { text } = await importAll({
      'a.md': [
        '[the plan](Work/Plan.md#goals), [Plan](Work/Plan.md), [site](https://x.com/Plan.md)',
        '[[Work/Plan]] [[Work/Plan#Goals]] [[Work/Plan#Goals|goals]] [[Plan]] [[Missing/Thing]] `[[Work/Plan]]`',
        '',
        '| a | b |',
        '| - | - |',
        '| [Plan](Work/Plan.md) | [the plan](Work/Plan.md) |',
      ].join('\n'),
      'Work/Plan.md': '[up](../a.md)',
    });
    expect(text['a.md'].split('\n')).toEqual([
      '[[Plan#goals|the plan]], [[Plan]], [site](https://x.com/Plan.md)',
      '[[Plan]] [[Plan#Goals]] [[Plan#Goals|goals]] [[Plan]] [[Missing/Thing]] `[[Work/Plan]]`',
      '',
      '| a | b |',
      '| - | - |',
      '| [[Plan]] | [[Plan\\|the plan]] |',
    ]);
    expect(text['Plan.md']).toBe('[[a|up]]');
  });
  it('leaves links alone when the name would open another document', async () => {
    const files = { 'a.md': '[plan](Plan.md)', 'Plan.md': '' };
    expect((await importAll(files, ['plan.md'])).text['a.md']).toBe('[plan](Plan.md)');
    const twice = { ...files, 'Old/Plan.md': '' };
    expect((await importAll(twice)).text['a.md']).toBe('[plan](Plan.md)');
  });
  it('keeps the original reference when an image cannot be stored', async () => {
    const { text, failedImages } = await importAll({ 'a.md': '![x](x.png)', 'x.png': 'bad' });
    expect(text['a.md']).toBe('![x](x.png)');
    expect(failedImages).toBe(1);
  });
  it('skips notes that are too large', async () => {
    const { plan } = await importAll({ 'a.md': '', 'big.md': 'x'.repeat(1024 * 1024 + 1) });
    expect(plan.skipped).toEqual(['big.md']);
    expect(plan.notes).toHaveLength(1);
  });
});
