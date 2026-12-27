/**
 * Minimal ZIP reader: stored and deflated entries, read from the file on demand so
 * a large archive is never held in memory as a whole.
 */
import { crc32 } from './zip';

export interface ArchiveEntry {
  /** Path inside the archive, with forward slashes. */
  path: string;
  size: number;
  blob: () => Promise<Blob>;
}

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** End record (22 bytes) plus the longest possible comment. */
const MAX_TAIL = 22 + 0xffff;

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const viewOf = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Tries UTF-8 first; Windows tools without the UTF-8 flag write the system encoding. */
export function decodeText(bytes: Uint8Array, chinese: boolean) {
  for (const encoding of chinese ? ['utf-8', 'gb18030'] : ['utf-8'])
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      // Not this encoding.
    }
  return new TextDecoder('windows-1252').decode(bytes);
}

/** Inflates to exactly `size` bytes; stops as soon as the data turns out larger. */
async function inflate(data: Blob, size: number) {
  const output = new Uint8Array(size);
  let length = 0;
  const reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > size) {
      await reader.cancel().catch(() => undefined);
      throw new Error('Unexpected entry size');
    }
    output.set(value, length);
    length += value.length;
  }
  if (length !== size) throw new Error('Unexpected entry size');
  return output;
}

/** Lists the files in an archive. Throws when it is not a readable ZIP file. */
export async function readZip(file: Blob, chinese = false): Promise<ArchiveEntry[]> {
  const tail = await bytesOf(file.slice(Math.max(0, file.size - MAX_TAIL)));
  const tailView = viewOf(tail);
  let end = tail.length - 22;
  while (end >= 0 && tailView.getUint32(end, true) !== END) end -= 1;
  if (end < 0) throw new Error('Not a ZIP file');
  const count = tailView.getUint16(end + 10, true);
  const size = tailView.getUint32(end + 12, true);
  const start = tailView.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || start === 0xffffffff)
    throw new Error('ZIP64 is not supported');
  const directory = await bytesOf(file.slice(start, start + size));
  const view = viewOf(directory);
  const entries: ArchiveEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > directory.length || view.getUint32(at, true) !== CENTRAL)
      throw new Error('Damaged ZIP directory');
    const encrypted = (view.getUint16(at + 8, true) & 1) !== 0;
    const method = view.getUint16(at + 10, true);
    const checksum = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const unpacked = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const offset = view.getUint32(at + 42, true);
    const path = decodeText(directory.subarray(at + 46, at + 46 + nameLength), chinese).replace(
      /\\/g,
      '/',
    );
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (path.endsWith('/')) continue;
    entries.push({
      path,
      size: unpacked,
      blob: async () => {
        if (encrypted || (method !== 0 && method !== 8)) throw new Error('Unsupported ZIP entry');
        const header = viewOf(await bytesOf(file.slice(offset, offset + 30)));
        if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL)
          throw new Error('Damaged ZIP entry');
        const from = offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const data = file.slice(from, from + packed);
        const bytes = method === 8 ? await inflate(data, unpacked) : await bytesOf(data);
        if (bytes.length !== unpacked || crc32(bytes) !== checksum)
          throw new Error('Damaged ZIP entry');
        return new Blob([bytes]);
      },
    });
  }
  return entries;
}
