import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeText, readZip } from './unzip';
import { crc32, createZip } from './zip';

const bytes = (text: string) => new TextEncoder().encode(text);

/** One deflated entry, as most tools write; `size` can lie about the original length. */
function deflated(name: Uint8Array, text: string, size = bytes(text).length) {
  const data = deflateRawSync(bytes(text));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc32(bytes(text)), 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(size, 24);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12);
  end.writeUInt32LE(30 + name.length + data.length, 16);
  return new Blob([Buffer.concat([local, name, data, central, name, end])]);
}

describe('zip reader', () => {
  it('reads what the writer creates', async () => {
    const zip = createZip([
      { name: '笔记/你好.md', data: bytes('# 你好') },
      { name: 'a.png', data: new Uint8Array([1, 2, 3]) },
    ]);
    const entries = await readZip(new Blob([zip]));
    expect(entries.map(({ path, size }) => [path, size])).toEqual([
      ['笔记/你好.md', 8],
      ['a.png', 3],
    ]);
    expect(await (await entries[0].blob()).text()).toBe('# 你好');
  });
  it('inflates entries', async () => {
    const text = 'Repeated. '.repeat(5000);
    const [entry] = await readZip(deflated(bytes('dir\\a.md'), text));
    expect(entry.path).toBe('dir/a.md');
    expect(await (await entry.blob()).text()).toBe(text);
  });
  it('refuses entries larger than declared, damaged data, and other files', async () => {
    const [bomb] = await readZip(deflated(bytes('a.md'), 'x'.repeat(100_000), 10));
    await expect(bomb.blob()).rejects.toThrow('size');
    const zip = createZip([{ name: 'a.md', data: bytes('hello') }]);
    zip[30 + 4] ^= 0xff;
    const [damaged] = await readZip(new Blob([zip]));
    await expect(damaged.blob()).rejects.toThrow('Damaged');
    await expect(readZip(new Blob(['not a zip']))).rejects.toThrow('Not a ZIP');
  });
  it('falls back to the encodings Windows tools use', async () => {
    const gbk = new Uint8Array([0xb1, 0xca, 0xbc, 0xc7]);
    expect(decodeText(gbk, true)).toBe('笔记');
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]), false)).toBe('café');
    const [entry] = await readZip(deflated(new Uint8Array([...gbk, 0x2e, 0x6d, 0x64]), 'x'), true);
    expect(entry.path).toBe('笔记.md');
  });
});
