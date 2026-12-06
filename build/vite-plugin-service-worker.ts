import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import type { OutputBundle, OutputChunk } from 'rollup';

const PUBLIC_FILES = [
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

/** Files the first screen needs: entry chunks, their static imports, and their CSS. */
export function shellFiles(bundle: OutputBundle) {
  const files = new Set<string>();
  const visit = (name: string) => {
    const chunk = bundle[name];
    if (!chunk || chunk.type !== 'chunk' || files.has(name)) return;
    files.add(name);
    const css = (chunk as OutputChunk & { viteMetadata?: { importedCss: Set<string> } })
      .viteMetadata?.importedCss;
    css?.forEach((file) => files.add(file));
    chunk.imports.forEach(visit);
  };
  Object.values(bundle).forEach((item) => {
    if (item.type === 'chunk' && item.isEntry) visit(item.fileName);
  });
  return [...files].sort();
}

/**
 * Emits `sw.js` with a precache list of the app shell. Lazily loaded chunks
 * (diagrams, formulas, highlighting, exports) are cached the first time they are used.
 */
export function serviceWorker(): Plugin {
  const template = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
  return {
    name: 'markedit-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const precache = [
        '/',
        '/index.html',
        ...shellFiles(bundle).map((file) => `/${file}`),
        ...PUBLIC_FILES,
      ];
      const version = createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace("'__VERSION__'", JSON.stringify(version))
          .replace('__PRECACHE__', JSON.stringify(precache, null, 2)),
      });
    },
  };
}
