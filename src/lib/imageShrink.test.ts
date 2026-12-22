import { describe, expect, it } from 'vitest';
import { isAnimated, targetSize } from './imageShrink';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((char) => char.charCodeAt(0)) : part,
    ),
  );
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const chunk = (name: string, length: number) =>
  bytes([0, 0, 0, length], name, Array<number>(length + 4).fill(0));
const png = (...chunks: Uint8Array[]) => bytes(PNG, ...chunks.map((part) => [...part]));

describe('image shrinking', () => {
  it('limits the short side, so photos shrink and long screenshots stay readable', () => {
    expect(targetSize(4032, 3024)).toEqual({ width: 2133, height: 1600 });
    expect(targetSize(3024, 4032)).toEqual({ width: 1600, height: 2133 });
    expect(targetSize(1170, 12000)).toEqual({ width: 1170, height: 12000 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('recognizes animated images', () => {
    expect(isAnimated('image/gif', bytes('GIF89a'))).toBe(true);
    expect(isAnimated('image/jpeg', bytes([255, 216]))).toBe(false);
    expect(isAnimated('image/png', png(chunk('IHDR', 13), chunk('acTL', 8)))).toBe(true);
    expect(isAnimated('image/png', png(chunk('IHDR', 13), chunk('IDAT', 4)))).toBe(false);
    const webp = (flags: number) => bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, flags]);
    expect(isAnimated('image/webp', webp(0x02))).toBe(true);
    expect(isAnimated('image/webp', webp(0x10))).toBe(false);
  });
});
