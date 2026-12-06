import { useEffect, useState } from 'react';
import type { ComponentProps } from 'react';

export type ResolveImage = (src: string) => string | undefined | Promise<string | undefined>;

/** Renders an image, letting the host map its source (for example to a locally stored blob). */
export function PreviewImage({
  src,
  resolve,
  ...props
}: Omit<ComponentProps<'img'>, 'src'> & { src?: string; resolve?: ResolveImage }) {
  const initial = src && resolve ? resolve(src) : undefined;
  const [resolved, setResolved] = useState<{ src: string; url: string | undefined } | null>(null);
  useEffect(() => {
    if (!src || !(initial instanceof Promise)) return;
    let active = true;
    void initial.then((url) => {
      if (active) setResolved({ src, url });
    });
    return () => {
      active = false;
    };
  }, [src, initial]);
  const url =
    typeof initial === 'string'
      ? initial
      : initial instanceof Promise
        ? resolved && resolved.src === src
          ? (resolved.url ?? src)
          : undefined
        : src;
  // `data-source` keeps the Markdown source so exporters can embed the original image.
  return <img {...props} src={url} data-source={src} loading="lazy" />;
}
