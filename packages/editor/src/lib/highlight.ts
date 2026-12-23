import hljs from 'highlight.js/lib/core';
const loaders = {
  javascript: () => import('highlight.js/lib/languages/javascript'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  python: () => import('highlight.js/lib/languages/python'),
  json: () => import('highlight.js/lib/languages/json'),
  css: () => import('highlight.js/lib/languages/css'),
  xml: () => import('highlight.js/lib/languages/xml'),
  bash: () => import('highlight.js/lib/languages/bash'),
  sql: () => import('highlight.js/lib/languages/sql'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  go: () => import('highlight.js/lib/languages/go'),
  java: () => import('highlight.js/lib/languages/java'),
  rust: () => import('highlight.js/lib/languages/rust'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  php: () => import('highlight.js/lib/languages/php'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  swift: () => import('highlight.js/lib/languages/swift'),
  dart: () => import('highlight.js/lib/languages/dart'),
  scala: () => import('highlight.js/lib/languages/scala'),
  lua: () => import('highlight.js/lib/languages/lua'),
  r: () => import('highlight.js/lib/languages/r'),
  perl: () => import('highlight.js/lib/languages/perl'),
  powershell: () => import('highlight.js/lib/languages/powershell'),
  scss: () => import('highlight.js/lib/languages/scss'),
  less: () => import('highlight.js/lib/languages/less'),
  graphql: () => import('highlight.js/lib/languages/graphql'),
  diff: () => import('highlight.js/lib/languages/diff'),
  dockerfile: () => import('highlight.js/lib/languages/dockerfile'),
  makefile: () => import('highlight.js/lib/languages/makefile'),
  nginx: () => import('highlight.js/lib/languages/nginx'),
  ini: () => import('highlight.js/lib/languages/ini'),
};
const aliases: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  html: 'xml',
  sh: 'bash',
  shell: 'bash',
  md: 'markdown',
  mjs: 'javascript',
  cjs: 'javascript',
  mts: 'typescript',
  cts: 'typescript',
  jsonc: 'json',
  json5: 'json',
  svg: 'xml',
  vue: 'xml',
  svelte: 'xml',
  zsh: 'bash',
  console: 'bash',
  golang: 'go',
  rs: 'rust',
  h: 'c',
  'c++': 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  'c#': 'csharp',
  yml: 'yaml',
  rb: 'ruby',
  kt: 'kotlin',
  pl: 'perl',
  ps1: 'powershell',
  gql: 'graphql',
  patch: 'diff',
  docker: 'dockerfile',
  make: 'makefile',
  toml: 'ini',
};
const pending = new Map<string, Promise<void>>();
export async function highlightCode(source: string, language: string): Promise<string | null> {
  const name = Object.hasOwn(aliases, language.toLowerCase())
    ? aliases[language.toLowerCase()]
    : language.toLowerCase();
  const loader = Object.hasOwn(loaders, name) ? loaders[name as keyof typeof loaders] : null;
  if (!loader || source.length > 100_000) return null;
  if (!pending.has(name)) {
    pending.set(
      name,
      loader()
        .then((module) => {
          hljs.registerLanguage(name, module.default);
        })
        .catch((error) => {
          pending.delete(name);
          throw error;
        }),
    );
  }
  await pending.get(name);
  return hljs.highlight(source, { language: name, ignoreIllegals: true }).value;
}
