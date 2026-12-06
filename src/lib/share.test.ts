import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, shareData, shareUrl } from './share';

describe('share links', () => {
  it('round-trips Unicode documents through a compact URL-safe payload', async () => {
    const doc = { name: '笔记 🌱.md', content: `# 标题\n\n${'重复的内容 '.repeat(500)}` };
    const data = await encodeShare(doc);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(data.length).toBeLessThan(doc.content.length / 4);
    expect(await decodeShare(data)).toEqual(doc);
  });

  it('builds a link that only uses the fragment', async () => {
    const url = new URL(await shareUrl({ name: 'a', content: 'b' }, 'https://x.test/app?q=1#old'));
    expect(url.origin + url.pathname).toBe('https://x.test/app');
    expect(url.search).toBe('');
    expect(shareData(url.hash)).not.toBeNull();
    expect(shareData('#other')).toBeNull();
  });

  it('rejects corrupted, foreign, and oversized payloads', async () => {
    await expect(decodeShare('not*base64')).rejects.toThrow();
    await expect(decodeShare('AAAA')).rejects.toThrow();
    const bomb = await encodeShare({ name: 'x', content: 'a'.repeat(3 * 1024 * 1024) });
    await expect(decodeShare(bomb)).rejects.toThrow('too large');
  });
});
