/**
 * A cheap check for clipboard HTML worth converting to Markdown. It lives apart
 * from the converter so the converter can load on demand.
 */
const STRUCTURE =
  /<(h[1-6]|li|table|strong|b|em|i|a|pre|code|blockquote|img|del|s|hr)[\s>]|font-weight:\s*(bold|[6-9]00)|font-style:\s*italic/i;

export const hasRichStructure = (html: string) => STRUCTURE.test(html);

type Converter = typeof import('./htmlToMarkdown');
let converter: Converter | null = null;
let loading: Promise<Converter> | null = null;

/** Loads the HTML-to-Markdown converter once; later calls reuse it. */
export function loadConverter() {
  loading ??= import('./htmlToMarkdown').then((module) => (converter = module));
  return loading;
}
/** The converter if it has already loaded. */
export const loadedConverter = () => converter;
