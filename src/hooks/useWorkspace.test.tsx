// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWorkspace } from './useWorkspace';
import { DocumentRepository, exportBackup, openRepository } from '../lib/documents';
import { renameLinks } from '../lib/docLinks';
import { DRAFT_KEY } from '../lib/draft';

let api: ReturnType<typeof useWorkspace>;
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
function Harness() {
  api = useWorkspace();
  return null;
}
async function mount() {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<Harness />);
  });
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(api.ready, api.error).toBe(true);
  });
}
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('markedit-workspace');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  vi.restoreAllMocks();
});

describe('工作台保存与切换', () => {
  it('saves typing that arrives while another document is opening', async () => {
    await mount();
    const firstId = api.active!.id;
    await act(async () => {
      await api.create({ name: 'b.md', content: 'b' });
    });
    await act(async () => {
      const switching = api.switchDocument(firstId);
      api.edit({ content: 'b, typed late' });
      await switching;
      await api.flush();
    });
    expect(api.active!.id).toBe(firstId);
    const late = api.documents.find((doc) => doc.name === 'b.md')!;
    expect(late.content).toBe('b, typed late');
  });
  it('输入后立即新建仍保存原文，切换回来内容不串到新文档', async () => {
    await mount();
    const originalId = api.active!.id;
    await act(async () => {
      api.edit({ content: '尚未等待防抖的内容' });
      await api.create({ name: '第二份.md', content: '独立内容' });
    });
    expect(api.active?.content).toBe('独立内容');
    await act(async () => {
      await api.switchDocument(originalId);
    });
    expect(api.active?.content).toBe('尚未等待防抖的内容');
  });
  it('写入失败阻止切换，编辑内容保留，重试后成功', async () => {
    await mount();
    const originalId = api.active!.id;
    const fail = vi
      .spyOn(DocumentRepository.prototype, 'save')
      .mockRejectedValueOnce(new DOMException('存储满', 'QuotaExceededError'));
    await act(async () => {
      api.edit({ content: '不能丢失' });
      await api.create();
    });
    expect(api.active?.id).toBe(originalId);
    expect(api.active?.content).toBe('不能丢失');
    expect(api.status).toBe('error');
    fail.mockRestore();
    await act(async () => {
      await api.flush();
    });
    expect(api.status).toBe('saved');
    const repo = await openRepository();
    expect((await repo.get(originalId))?.content).toBe('不能丢失');
    repo.close();
  });
  it('保存事务期间的新输入不被旧保存结果覆盖', async () => {
    await mount();
    const original = DocumentRepository.prototype.save;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(DocumentRepository.prototype, 'save').mockImplementationOnce(async function (
      this: DocumentRepository,
      doc,
    ) {
      await gate;
      return original.call(this, doc);
    });
    await act(async () => {
      api.edit({ content: '第一段' });
    });
    let saving!: Promise<void>;
    await act(async () => {
      saving = api.flush();
    });
    await act(async () => {
      api.edit({ content: '第一段与继续输入' });
      release();
      await saving;
    });
    expect(api.active?.content).toBe('第一段与继续输入');
    expect(api.status).toBe('pending');
    await act(async () => {
      await api.flush();
    });
    expect(api.status).toBe('saved');
  });
  it('冲突阻止覆盖，可把本页修改另存副本', async () => {
    await mount();
    const id = api.active!.id;
    const repo = await openRepository();
    const remote = (await repo.get(id))!;
    await repo.save({ ...remote, content: '其他标签页内容' });
    await act(async () => {
      api.edit({ content: '我的未保存内容' });
      await api.flush().catch(() => undefined);
    });
    expect(api.conflict).toBe(true);
    expect(api.active?.content).toBe('我的未保存内容');
    await act(async () => {
      await api.saveCopy();
    });
    expect(api.active?.id).not.toBe(id);
    expect(api.active?.content).toBe('我的未保存内容');
    expect((await repo.get(id))?.content).toBe('其他标签页内容');
    repo.close();
  });
  it('迁移后旧 localStorage 草稿仍保留为原始备份', async () => {
    const legacy = JSON.stringify({ version: 1, name: '旧稿.md', content: '迁移内容' });
    localStorage.setItem(DRAFT_KEY, legacy);
    await mount();
    expect(api.active?.content).toBe('迁移内容');
    expect(localStorage.getItem(DRAFT_KEY)).toBe(legacy);
  });
});

describe('unsaved edits survive leaving the page', () => {
  async function remount() {
    await act(async () => root.unmount());
    host.remove();
    await mount();
  }

  it('restores edits made just before the page went away and saves them', async () => {
    await mount();
    const id = api.active!.id;
    act(() => api.edit({ content: 'typed right before closing' }));
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem(`markedit-unsaved:${id}`)).toContain('typed right before closing');
    await remount();
    expect(api.active?.id).toBe(id);
    expect(api.active?.content).toBe('typed right before closing');
    expect(api.recovered).toEqual({ kind: 'applied', name: api.active!.name });
    await act(async () => {
      await api.flush();
    });
    const repo = await openRepository();
    expect((await repo.get(id))?.content).toBe('typed right before closing');
    repo.close();
    expect(localStorage.getItem(`markedit-unsaved:${id}`)).toBeNull();
  });

  it('keeps rescued text as a copy when another tab saved in the meantime', async () => {
    await mount();
    const id = api.active!.id;
    act(() => api.edit({ content: 'my unsaved text' }));
    window.dispatchEvent(new Event('pagehide'));
    await act(async () => root.unmount());
    host.remove();
    const repo = await openRepository();
    await repo.save({ ...(await repo.get(id))!, content: 'other tab text' });
    await mount();
    expect((await repo.get(id))?.content).toBe('other tab text');
    const copy = (await repo.list()).find((doc) => doc.content === 'my unsaved text');
    expect(copy?.name).toMatch(/\(recovered\)\.md$/);
    expect(api.recovered?.kind).toBe('copied');
    repo.close();
  });

  it('only asks before leaving when the text cannot be kept', async () => {
    await mount();
    act(() => api.edit({ content: 'pending' }));
    const kept = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(kept);
    expect(kept.defaultPrevented).toBe(false);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const blocked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(blocked);
    expect(blocked.defaultPrevented).toBe(true);
  });

  it('drops rescued text the store already has', async () => {
    await mount();
    const id = api.active!.id;
    act(() => api.edit({ content: 'saved anyway' }));
    window.dispatchEvent(new Event('pagehide'));
    await act(async () => {
      await api.flush();
    });
    // A save that finished cleans up the rescued copy.
    expect(localStorage.getItem(`markedit-unsaved:${id}`)).toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    await remount();
    expect(api.recovered).toBeNull();
    expect(api.documents.filter((doc) => doc.deletedAt === null)).toHaveLength(1);
  });
});

describe('sync', () => {
  const link = { fileId: 'id:1', path: '/Getting started.md', rev: 'r1', hash: 'h' };

  it('applies pulls to the open document, keeps typing that came first, and keeps links through saves', async () => {
    await mount();
    const id = api.active!.id;
    let docs = await api.syncDocuments();
    let revision = docs.find((doc) => doc.id === id)!.revision;
    await act(async () => {
      await api.applySync([
        {
          kind: 'pull',
          id,
          revision,
          name: 'Getting started.md',
          content: 'from Dropbox',
          sync: link,
        },
      ]);
    });
    expect(api.active!.content).toBe('from Dropbox');

    // Typing that lands before the pass applies wins; the pull is skipped.
    docs = await api.syncDocuments();
    revision = docs.find((doc) => doc.id === id)!.revision;
    await act(async () => {
      api.edit({ content: 'typed' });
      await api.applySync([
        { kind: 'pull', id, revision, name: 'Getting started.md', content: 'older', sync: link },
      ]);
    });
    expect(api.active!.content).toBe('typed');
    await act(async () => {
      api.edit({ content: 'typed more' });
      await api.flush();
    });
    const repo = await openRepository();
    const stored = (await repo.get(id))!;
    expect(stored).toMatchObject({ content: 'typed more', sync: link });
    expect(JSON.parse(exportBackup([stored])).documents[0].sync).toBeUndefined();
    await act(async () => {
      await api.unlinkSync();
    });
    expect((await repo.get(id))!.sync).toBeUndefined();
    repo.close();
  });

  it('keeps typing that arrives while a sync pass is being applied', async () => {
    await mount();
    const id = api.active!.id;
    const { revision } = (await api.syncDocuments()).find((doc) => doc.id === id)!;
    await act(async () => {
      const pass = api.applySync([{ kind: 'link', id, revision, sync: link }]);
      api.edit({ content: '# Written on the laptop' });
      await pass;
    });
    expect(api.active!.content).toBe('# Written on the laptop');
    expect(api.conflict).toBe(false);
    await act(async () => {
      await api.flush();
    });
    const repo = await openRepository();
    expect(await repo.get(id)).toMatchObject({ content: '# Written on the laptop', sync: link });
    repo.close();
  });

  it('leaves the inputs usable and shows typing while a sync pass is being applied', async () => {
    await mount();
    const id = api.active!.id;
    const { revision } = (await api.syncDocuments()).find((doc) => doc.id === id)!;
    let pass!: Promise<void>;
    act(() => {
      pass = api.applySync([{ kind: 'link', id, revision, sync: link }]);
    });
    expect(api).toMatchObject({ busy: true, locked: false });
    act(() => api.edit({ name: 'Typed.md' }));
    expect(api.active!.name).toBe('Typed.md');
    await act(() => pass);
    expect(api).toMatchObject({ busy: false, locked: false });
    expect(api.active!.name).toBe('Typed.md');

    // Actions the person starts still lock them.
    let switched!: Promise<boolean>;
    act(() => {
      switched = api.create({ name: 'b.md', content: '' });
    });
    expect(api.locked).toBe(true);
    await act(async () => void (await switched));
    expect(api.locked).toBe(false);
  });

  it('flags a conflict when a pull changes the text being typed into', async () => {
    await mount();
    const id = api.active!.id;
    const { revision } = (await api.syncDocuments()).find((doc) => doc.id === id)!;
    await act(async () => {
      const pass = api.applySync([
        { kind: 'pull', id, revision, name: 'Getting started.md', content: 'phone', sync: link },
      ]);
      api.edit({ content: 'laptop' });
      await pass;
    });
    expect(api.active!.content).toBe('laptop');
    expect(api.conflict).toBe(true);
    const repo = await openRepository();
    expect((await repo.get(id))!.content).toBe('phone');
    repo.close();
  });

  it('opens another document when sync trashes the open one', async () => {
    await mount();
    await act(async () => {
      await api.create({ name: 'b.md', content: 'b' });
    });
    const id = api.active!.id;
    const { revision } = (await api.syncDocuments()).find((doc) => doc.id === id)!;
    await act(async () => {
      await api.applySync([{ kind: 'trash', id, revision }]);
    });
    expect(api.active!.id).not.toBe(id);
    expect(api.documents.find((doc) => doc.id === id)!.deletedAt).not.toBeNull();
  });
});

describe('organizing documents', () => {
  it('tags and pins the open document mid-edit without a conflict or a new edit time', async () => {
    await mount();
    const id = api.active!.id;
    await act(async () => {
      api.edit({ content: 'typing' });
      await api.organize([id], () => ({ tags: ['Work', ' work '], pinned: true }));
    });
    expect(api.active).toMatchObject({ content: 'typing', tags: ['Work'], pinned: true });
    const repo = await openRepository();
    const stored = (await repo.get(id))!;
    expect(stored.content).toBe('typing');
    await act(async () => {
      api.edit({ content: 'more typing' });
      await api.flush();
    });
    expect(api.conflict).toBe(false);
    expect((await repo.get(id))!).toMatchObject({ content: 'more typing', tags: ['Work'] });
    const editedAt = (await repo.get(id))!.updatedAt;
    await act(async () => {
      await api.organize([id], () => ({ pinned: false }));
    });
    const after = (await repo.get(id))!;
    // Unpinning is not an edit: the document keeps its place in "recently edited".
    expect(after.updatedAt).toBe(editedAt);
    expect(after).toMatchObject({ pinned: false, tags: ['Work'] });
    repo.close();
  });

  it('updates links after a rename, including unsaved text in the open document', async () => {
    await mount();
    await act(async () => {
      await api.create({ name: 'Other.md', content: 'See [[Roadmap|plan]] and `[[Roadmap]]`.' });
    });
    const other = api.active!.id;
    await act(async () => {
      await api.create({ name: 'Plan.md', content: '' });
    });
    let count: number | null = null;
    await act(async () => {
      api.edit({ content: 'Self: [[roadmap]]' });
      count = await api.relink((doc) => renameLinks(doc.content, 'Roadmap.md', 'Plan.md'));
    });
    expect(count).toBe(2);
    expect(api.active!.content).toBe('Self: [[Plan]]');
    const repo = await openRepository();
    expect((await repo.get(other))!.content).toBe('See [[Plan|plan]] and `[[Roadmap]]`.');
    expect((await repo.get(api.active!.id))!.content).toBe('Self: [[Plan]]');
    repo.close();
  });

  it('moves several documents to the trash and opens one that is left', async () => {
    await mount();
    const first = api.active!.id;
    await act(async () => {
      await api.create({ name: 'b.md', content: 'b' });
    });
    const second = api.active!.id;
    await act(async () => {
      await api.create({ name: 'c.md', content: 'c' });
    });
    const third = api.active!.id;
    await act(async () => {
      await api.removeMany([second, third]);
    });
    expect(api.active?.id).toBe(first);
    expect(
      api.documents
        .filter((doc) => doc.deletedAt !== null)
        .map((doc) => doc.id)
        .sort(),
    ).toEqual([second, third].sort());
  });
});
