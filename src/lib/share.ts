/**
 * Share links carry the whole document in the URL fragment: `#share=<data>`.
 * Fragments are never sent to a server, so sharing needs no backend and the
 * hosting site never sees the content. Data is deflate-compressed JSON in base64url.
 */
export interface SharedDocument {
  name: string;
  content: string;
}

export const SHARE_PREFIX = '#share=';
/** Longer links are cut off by many chat apps and mail clients. */
export const MAX_SHARE_URL_LENGTH = 32_000;
const MAX_DECODED_BYTES = 2 * 1024 * 1024;
const VERSION = 1;

function toBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(text: string) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Invalid share data');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function collect(stream: ReadableStream<Uint8Array>, limit = Infinity) {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    // Refuse decompression bombs before they exhaust memory.
    if (total > limit) {
      await reader.cancel();
      throw new Error('Shared document is too large');
    }
    parts.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
const transform = (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);

export async function encodeShare(document: SharedDocument) {
  const json = JSON.stringify({ v: VERSION, n: document.name, c: document.content });
  const compressed = await collect(
    transform(new TextEncoder().encode(json), new CompressionStream('deflate-raw')),
  );
  return toBase64Url(compressed);
}

export async function decodeShare(data: string): Promise<SharedDocument> {
  const json = await collect(
    transform(fromBase64Url(data), new DecompressionStream('deflate-raw')),
    MAX_DECODED_BYTES,
  );
  const value: unknown = JSON.parse(new TextDecoder().decode(json));
  const record = value as { v?: unknown; n?: unknown; c?: unknown } | null;
  if (
    !record ||
    record.v !== VERSION ||
    typeof record.n !== 'string' ||
    typeof record.c !== 'string' ||
    record.n.length > 200
  )
    throw new Error('Invalid share data');
  return { name: record.n, content: record.c };
}

export async function shareUrl(document: SharedDocument, base = window.location.href) {
  const url = new URL(base);
  url.search = '';
  url.hash = `share=${await encodeShare(document)}`;
  return url.href;
}

/** Returns the encoded payload when the hash is a share link. */
export function shareData(hash = window.location.hash) {
  return hash.startsWith(SHARE_PREFIX) ? hash.slice(SHARE_PREFIX.length) : null;
}

export const supportsShareLinks = () =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
