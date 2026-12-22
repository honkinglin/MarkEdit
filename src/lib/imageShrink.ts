/**
 * Makes large pasted photos and screenshots smaller before they are stored, so
 * backups and sync stay quick. Loaded only when a large image is added.
 */

/** Longest allowed short side: sharp at the widest preview, and long screenshots stay readable. */
const MAX_SHORT_SIDE = 1600;
/** iOS Safari draws nothing on canvases with more pixels than this. */
const MAX_PIXELS = 16_000_000;
/** The result must be under this share of the original size, or the original is kept. */
const WORTHWHILE = 0.8;

export function targetSize(width: number, height: number) {
  const scale = Math.min(1, MAX_SHORT_SIDE / Math.min(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Whether a GIF, APNG, or animated WebP, which a canvas would reduce to one frame. */
export function isAnimated(type: string, bytes: Uint8Array) {
  if (type === 'image/gif') return true;
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (type === 'image/webp') return text(12) === 'VP8X' && (bytes[20] & 0x02) !== 0;
  if (type !== 'image/png') return false;
  // Walk the PNG chunks: an animation control chunk comes before the image data.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at)) {
    const name = text(at + 4);
    if (name === 'acTL') return true;
    if (name === 'IDAT') return false;
  }
  return false;
}

function isOpaque(context: CanvasRenderingContext2D, width: number, height: number) {
  // In strips, so a large image does not need a second full copy in memory.
  for (let top = 0; top < height; top += 256) {
    const { data } = context.getImageData(0, top, width, Math.min(256, height - top));
    for (let index = 3; index < data.length; index += 4) if (data[index] < 255) return false;
  }
  return true;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Resolves to a smaller image, or to the original when it cannot be made much smaller. */
export async function shrinkImage(file: Blob): Promise<Blob> {
  let bitmap: ImageBitmap | null = null;
  try {
    if (isAnimated(file.type, new Uint8Array(await file.arrayBuffer()))) return file;
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = targetSize(bitmap.width, bitmap.height);
    if (width * height > MAX_PIXELS) return file;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    // JPEG has no transparency, so images that use it keep their own format.
    const type =
      file.type === 'image/jpeg' || isOpaque(context, width, height) ? 'image/jpeg' : file.type;
    const smaller = await encode(canvas, type, type === 'image/jpeg' ? 0.88 : 0.9);
    return smaller && smaller.size < file.size * WORTHWHILE ? smaller : file;
  } catch {
    // Too large for this browser's canvas, or not decodable: keep what was pasted.
    return file;
  } finally {
    bitmap?.close();
  }
}
