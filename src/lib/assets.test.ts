import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  assetDataUrl,
  assetPaths,
  base64ToBytes,
  bytesToBase64,
  collectAssets,
  getAsset,
  isAssetPath,
  parseBackupAssets,
  restoreAssets,
  saveImage,
} from './assets';
import { exportBackup, parseBackup, parseBackupImages } from './documents';

const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], { type: 'image/png' });

describe('local image assets', () => {
  it('stores an image under a portable relative path', async () => {
    const path = await saveImage(png());
    expect(isAssetPath(path)).toBe(true);
    expect(path).toMatch(/^assets\/[a-f0-9]{16}\.png$/);
    const stored = await getAsset(path);
    expect(new Uint8Array(stored!.data)).toEqual(new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
    expect(await assetDataUrl(path)).toBe(
      `data:image/png;base64,${bytesToBase64(new Uint8Array([137, 80, 78, 71, 1, 2, 3]))}`,
    );
  });

  it('rejects non-image types and unsafe paths', async () => {
    await expect(saveImage(new Blob(['<svg/>'], { type: 'image/svg+xml' }))).rejects.toThrow();
    expect(isAssetPath('assets/../secret.png')).toBe(false);
    expect(isAssetPath('https://example.com/assets/0123456789ab.png')).toBe(false);
    expect(await getAsset('../x.png')).toBeUndefined();
  });

  it('finds unique references across documents and snapshots', () => {
    const a = '![one](assets/0123456789abcdef.png) ![two](assets/fedcba9876543210.jpg)';
    const b = '![again](assets/0123456789abcdef.png) assets/not-an-id.png';
    expect(assetPaths(a, b)).toEqual([
      'assets/0123456789abcdef.png',
      'assets/fedcba9876543210.jpg',
    ]);
  });

  it('round-trips images through a backup', async () => {
    const path = await saveImage(png());
    const content = `# Pic\n\n![shot](${path})`;
    const doc = {
      id: '1',
      name: 'Pic.md',
      content,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      revision: 1,
      snapshots: [],
    };
    const raw = exportBackup([doc], await collectAssets([content]));
    expect(parseBackup(raw)[0].content).toBe(content);
    const images = parseBackupImages(raw);
    expect(images).toHaveLength(1);
    expect(base64ToBytes(images[0].data)).toEqual(new Uint8Array([137, 80, 78, 71, 1, 2, 3]));
    await restoreAssets(images);
    expect(await getAsset(path)).toBeDefined();
  });

  it('accepts version 1 backups and rejects malformed image entries', () => {
    const v1 = JSON.stringify({ format: 'markedit-backup', version: 1, documents: [] });
    expect(parseBackupImages(v1)).toEqual([]);
    expect(() =>
      parseBackupAssets([{ path: 'assets/0123456789abcdef.png', type: 'text/html', data: '' }]),
    ).toThrow();
    expect(() => parseBackupAssets([{ path: '../x.png', type: 'image/png', data: '' }])).toThrow();
  });
});

describe('cleanupUnusedAssets', () => {
  it('deletes only old images that nothing references', async () => {
    const { cleanupUnusedAssets, putAsset } = await import('./assets');
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const data = new Uint8Array([1, 2, 3]).buffer;
    const used = 'assets/aaaaaaaaaaaaaaaa.png';
    const unusedOld = 'assets/bbbbbbbbbbbbbbbb.png';
    const unusedNew = 'assets/cccccccccccccccc.png';
    const inSnapshot = 'assets/dddddddddddddddd.jpg';
    for (const [path, age] of [
      [used, 30],
      [unusedOld, 30],
      [unusedNew, 1],
      [inSnapshot, 30],
    ] as const)
      await putAsset({ path, type: 'image/png', data, createdAt: now - age * day });

    const removed = await cleanupUnusedAssets([`![a](${used})`, `old ![b](${inSnapshot})`], {
      now,
    });
    expect(removed).toContain(unusedOld);
    expect(removed).not.toContain(used);
    expect(removed).not.toContain(unusedNew);
    expect(removed).not.toContain(inSnapshot);
    expect(await getAsset(unusedOld)).toBeUndefined();
    expect(await getAsset(used)).toBeDefined();
    expect(await getAsset(unusedNew)).toBeDefined();
  });
});
