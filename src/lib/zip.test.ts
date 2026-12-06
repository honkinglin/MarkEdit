import { describe, expect, it } from 'vitest';
import { crc32, createZip } from './zip';

describe('zip writer', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('writes stored entries with UTF-8 names and a valid directory', () => {
    const data = new TextEncoder().encode('# 你好');
    const zip = createZip(
      [
        { name: '笔记.md', data },
        { name: 'assets/a.png', data: new Uint8Array([1, 2, 3]) },
      ],
      new Date(2026, 0, 2, 3, 4, 6),
    );
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const directory = view.getUint32(end + 16, true);
    expect(view.getUint32(directory, true)).toBe(0x02014b50);
    const nameLength = view.getUint16(26, true);
    expect(new TextDecoder().decode(zip.subarray(30, 30 + nameLength))).toBe('笔记.md');
    expect(
      new TextDecoder().decode(zip.subarray(30 + nameLength, 30 + nameLength + data.length)),
    ).toBe('# 你好');
  });
});
