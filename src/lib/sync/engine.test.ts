// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DropboxClient } from './dropbox';
import { SyncPausedError, fileName, syncOnce, textHash } from './engine';
import type { AssetStore, LocalChange, LocalLibrary, SyncDocument } from './engine';
import { FakeDropbox } from './fakeDropbox';

/** A device: a library with the same revision rules as the real repository. */
class Device implements LocalLibrary, AssetStore {
  docs: SyncDocument[] = [];
  images = new Map<string, { type: string; data: ArrayBuffer }>();
  private next = 0;
  constructor(readonly client: DropboxClient) {}

  add(name: string, content: string, pristine = false) {
    const doc: SyncDocument = {
      id: `d${(this.next += 1)}`,
      name,
      content,
      revision: 1,
      deletedAt: null,
      pristine,
    };
    this.docs.push(doc);
    return doc;
  }
  byName(name: string) {
    return this.docs.find((doc) => doc.name === name && doc.deletedAt === null);
  }
  names() {
    return this.docs
      .filter((doc) => doc.deletedAt === null)
      .map((doc) => doc.name)
      .sort();
  }
  edit(doc: SyncDocument, change: Partial<Pick<SyncDocument, 'name' | 'content' | 'folder'>>) {
    Object.assign(doc, change, { revision: doc.revision + 1, pristine: false });
  }
  trash(doc: SyncDocument) {
    Object.assign(doc, { deletedAt: 1, revision: doc.revision + 1 });
  }
  sync() {
    return syncOnce(this.client, this, this);
  }

  async list() {
    return structuredClone(this.docs);
  }
  async apply(changes: LocalChange[]) {
    for (const change of changes) {
      if (change.kind === 'create') {
        Object.assign(this.add(change.name, change.content), {
          sync: change.sync,
          folder: change.folder ?? '',
        });
        continue;
      }
      const doc = this.docs.find((entry) => entry.id === change.id)!;
      const current = doc.revision === change.revision;
      if (change.kind === 'link') {
        doc.sync = change.sync ?? undefined;
        if (change.name && current) doc.name = change.name;
        if (change.folder !== undefined && current) doc.folder = change.folder;
      } else if (change.kind === 'pull' && current) {
        Object.assign(doc, {
          name: change.name,
          content: change.content,
          sync: change.sync,
          revision: doc.revision + 1,
          ...(change.folder !== undefined && { folder: change.folder }),
        });
      } else if (change.kind === 'trash' && current) {
        Object.assign(doc, { deletedAt: 2, sync: undefined, revision: doc.revision + 1 });
      }
    }
  }
  async get(path: string) {
    return this.images.get(path);
  }
  async put(path: string, type: string, data: ArrayBuffer) {
    this.images.set(path, { type, data });
  }
}

const tokens = { accessToken: '', refreshToken: 'fake-refresh', expiresAt: 0 };
let dropbox: FakeDropbox;
const device = () => new Device(new DropboxClient('key', tokens, () => undefined, dropbox.fetch));
beforeEach(() => {
  dropbox = new FakeDropbox();
});

describe('helpers', () => {
  it('maps names to safe Markdown file names', () => {
    expect(fileName('Plan.md')).toBe('Plan.md');
    expect(fileName(' a/b: c? ')).toBe('a-b- c-.md');
    expect(fileName('Notes.')).toBe('Notes.md');
    expect(fileName('')).toBe('Untitled.md');
    expect(textHash('a')).not.toBe(textHash('b'));
  });
});

describe('syncOnce', () => {
  it('uploads a library, then brings it to a second device and keeps both in step', async () => {
    const laptop = device();
    laptop.add('Plan.md', '# Plan');
    laptop.add('笔记.md', '你好');
    expect(await laptop.sync()).toMatchObject({ uploaded: 2 });
    expect(dropbox.paths()).toEqual(['/Plan.md', '/笔记.md']);

    const phone = device();
    await phone.sync();
    expect(phone.names()).toEqual(['Plan.md', '笔记.md']);

    phone.edit(phone.byName('Plan.md')!, { content: '# Plan\n\nFrom the phone' });
    await phone.sync();
    expect(dropbox.text('/Plan.md')).toBe('# Plan\n\nFrom the phone');
    await laptop.sync();
    expect(laptop.byName('Plan.md')!.content).toBe('# Plan\n\nFrom the phone');

    // Nothing changed: no transfers.
    expect(await laptop.sync()).toMatchObject({ uploaded: 0, downloaded: 0 });
  });

  it('follows renames in both directions', async () => {
    const laptop = device();
    const doc = laptop.add('Old.md', 'text');
    await laptop.sync();
    laptop.edit(doc, { name: 'New name' });
    await laptop.sync();
    expect(dropbox.paths()).toEqual(['/New name.md']);
    expect(doc.name).toBe('New name');

    dropbox.rename('/New name.md', '/Renamed elsewhere.md');
    await laptop.sync();
    expect(doc.name).toBe('Renamed elsewhere.md');
    expect(doc.content).toBe('text');
  });

  it('keeps folders in step with Dropbox folders', async () => {
    const laptop = device();
    const plan = laptop.add('Plan.md', 'text');
    plan.folder = 'Work/Q3';
    laptop.add('Top.md', 'top');
    await laptop.sync();
    expect(dropbox.paths()).toEqual(['/Top.md', '/Work/Q3/Plan.md']);

    const phone = device();
    await phone.sync();
    expect(phone.byName('Plan.md')!.folder).toBe('Work/Q3');
    expect(phone.byName('Top.md')!.folder).toBe('');

    // Moved here: the file moves too, keeping its history.
    laptop.edit(plan, { folder: 'Archive' });
    expect(await laptop.sync()).toMatchObject({ uploaded: 0 });
    expect(dropbox.paths()).toEqual(['/Archive/Plan.md', '/Top.md']);
    await phone.sync();
    expect(phone.byName('Plan.md')!.folder).toBe('Archive');

    // Moved in Dropbox: the document follows; a case-only difference is not a move.
    dropbox.rename('/Archive/Plan.md', '/archive/Plan.md');
    await laptop.sync();
    expect(dropbox.paths()).toEqual(['/Top.md', '/archive/Plan.md']);
    dropbox.rename('/archive/Plan.md', '/Done/Plan.md');
    await laptop.sync();
    expect(plan.folder).toBe('Done');
    expect(await laptop.sync()).toMatchObject({ uploaded: 0, downloaded: 0 });
  });

  it('keeps both versions when both sides changed', async () => {
    const laptop = device();
    const doc = laptop.add('Plan.md', 'v1');
    await laptop.sync();
    dropbox.put('/Plan.md', 'v2 from phone');
    laptop.edit(doc, { content: 'v2 from laptop' });
    const report = await laptop.sync();
    expect(report.conflicts).toEqual(['Plan.md']);
    expect(dropbox.text('/Plan.md')).toBe('v2 from phone');
    expect(dropbox.text(doc.sync!.path)).toBe('v2 from laptop');
    expect(doc.name).toBe('Plan (conflicted copy).md');
    expect(laptop.byName('Plan.md')!.content).toBe('v2 from phone');
    expect(report.conflictPairs).toEqual([
      { id: doc.id, fileId: laptop.byName('Plan.md')!.sync!.fileId },
    ]);
    expect(await laptop.sync()).toMatchObject({ uploaded: 0, downloaded: 0, conflicts: [] });
  });

  it('does not overwrite text typed while the pass was running', async () => {
    const laptop = device();
    const doc = laptop.add('Plan.md', 'v1');
    await laptop.sync();
    dropbox.put('/Plan.md', 'v2 from phone');
    // The user types after the library was read but before changes are applied.
    const list = laptop.list.bind(laptop);
    laptop.list = async () => {
      const snapshot = await list();
      laptop.edit(doc, { content: 'typed meanwhile' });
      return snapshot;
    };
    await laptop.sync();
    expect(doc.content).toBe('typed meanwhile');
    laptop.list = list;
    const report = await laptop.sync();
    expect(report.conflicts).toEqual(['Plan.md']);
    expect(laptop.names()).toContain('Plan.md');
    expect(laptop.docs.map((entry) => entry.content)).toEqual(
      expect.arrayContaining(['typed meanwhile', 'v2 from phone']),
    );
  });

  it('keeps both versions when the other side changes while a pass is running', async () => {
    const laptop = device();
    const doc = laptop.add('Plan.md', 'start');
    await laptop.sync();
    laptop.edit(doc, { content: 'laptop' });
    const list = laptop.list.bind(laptop);
    // The pass has read Dropbox's file list; the phone saves before the laptop uploads.
    laptop.list = async () => {
      dropbox.put('/Plan.md', 'phone');
      return list();
    };
    // Reported in the same pass, with both versions here to compare.
    const report = await laptop.sync();
    expect(report.conflicts).toEqual(['Plan.md']);
    const theirs = laptop.docs.find((entry) => entry.content === 'phone');
    expect(report.conflictPairs).toEqual([{ id: doc.id, fileId: theirs?.sync?.fileId }]);
    laptop.list = list;
    expect(await laptop.sync()).toMatchObject({ uploaded: 0, downloaded: 0, conflicts: [] });
    expect(laptop.docs.map((entry) => entry.content).sort()).toEqual(['laptop', 'phone']);
    expect(dropbox.paths()).toHaveLength(2);
  });

  it('moves deletions both ways without losing edited text', async () => {
    const laptop = device();
    const kept = laptop.add('Keep.md', 'a');
    const gone = laptop.add('Gone.md', 'b');
    const edited = laptop.add('Edited.md', 'c');
    await laptop.sync();

    laptop.trash(gone);
    dropbox.delete('/Keep.md');
    dropbox.delete('/Edited.md');
    laptop.edit(edited, { content: 'c, edited here' });
    const report = await laptop.sync();
    expect(report).toMatchObject({ removedRemote: 1, trashedLocal: 1 });
    expect(kept.deletedAt).not.toBeNull();
    expect(dropbox.paths()).toEqual(['/Edited.md']);
    expect(dropbox.text('/Edited.md')).toBe('c, edited here');
  });

  it('pauses instead of trashing most of the library when files vanish at once', async () => {
    const laptop = device();
    for (let index = 0; index < 8; index += 1) laptop.add(`Doc ${index}.md`, `text ${index}`);
    await laptop.sync();
    for (const path of dropbox.paths().slice(0, 6)) dropbox.delete(path);
    await expect(laptop.sync()).rejects.toBeInstanceOf(SyncPausedError);
    expect(laptop.names()).toHaveLength(8);
  });

  it('keeps a file changed elsewhere after it was trashed here', async () => {
    const laptop = device();
    const doc = laptop.add('Plan.md', 'v1');
    await laptop.sync();
    laptop.trash(doc);
    dropbox.put('/Plan.md', 'still needed');
    await laptop.sync();
    expect(laptop.byName('Plan.md')!.content).toBe('still needed');
    expect(dropbox.paths()).toEqual(['/Plan.md']);
  });

  it('pairs documents by name on the first sync', async () => {
    dropbox.put('/Getting started.md', 'edited welcome');
    dropbox.put('/Same.md', 'same');
    dropbox.put('/Different.md', 'theirs');
    const phone = device();
    phone.add('Getting started.md', 'fresh welcome', true);
    phone.add('Same.md', 'same');
    phone.add('Different.md', 'mine');
    await phone.sync();
    expect(phone.byName('Getting started.md')!.content).toBe('edited welcome');
    expect(phone.names()).toEqual([
      'Different (1).md',
      'Different.md',
      'Getting started.md',
      'Same.md',
    ]);
    expect(dropbox.paths()).toHaveLength(4);
  });

  it('syncs referenced images through /assets', async () => {
    const laptop = device();
    const image = 'assets/0123456789abcdef.png';
    laptop.add('Pic.md', `![x](${image})`);
    laptop.images.set(image, { type: 'image/png', data: new Uint8Array([1, 2, 3]).buffer });
    await laptop.sync();
    expect(dropbox.paths()).toContain(`/${image}`);

    const phone = device();
    await phone.sync();
    expect(new Uint8Array(phone.images.get(image)!.data)).toEqual(new Uint8Array([1, 2, 3]));
    expect(phone.names()).toEqual(['Pic.md']);
  });
});
