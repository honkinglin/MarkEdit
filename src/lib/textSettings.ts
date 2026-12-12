/** Reading and writing comfort: the editor's font, the text size, and the line width. */

export type EditorFont = 'mono' | 'sans' | 'serif';
export type TextSize = 'small' | 'default' | 'large' | 'larger';
export type LineWidth = 'narrow' | 'medium' | 'wide';

export interface TextSettings {
  font: EditorFont;
  size: TextSize;
  width: LineWidth;
}

export const DEFAULT_TEXT_SETTINGS: TextSettings = {
  font: 'mono',
  size: 'default',
  width: 'medium',
};

export const FONTS: Record<EditorFont, string> = {
  mono: "'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
  sans: "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif",
  serif: "'Iowan Old Style', Charter, Georgia, 'Songti SC', 'Noto Serif CJK SC', 'SimSun', serif",
};
export const SCALES: Record<TextSize, number> = {
  small: 0.9,
  default: 1,
  large: 1.15,
  larger: 1.3,
};
export const WIDTHS: Record<LineWidth, string> = {
  narrow: '660px',
  medium: '820px',
  wide: '1080px',
};

const pick = <T extends string>(value: unknown, options: Record<T, unknown>, fallback: T): T =>
  typeof value === 'string' && value in options ? (value as T) : fallback;

/** Accepts anything stored earlier; unknown values fall back to the defaults. */
export function parseTextSettings(value: unknown): TextSettings {
  const source = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    font: pick(source.font, FONTS, DEFAULT_TEXT_SETTINGS.font),
    size: pick(source.size, SCALES, DEFAULT_TEXT_SETTINGS.size),
    width: pick(source.width, WIDTHS, DEFAULT_TEXT_SETTINGS.width),
  };
}

/** Applies the settings as CSS variables on the page. */
export function applyTextSettings(
  settings: TextSettings,
  root: HTMLElement = document.documentElement,
) {
  root.style.setProperty('--editor-font', FONTS[settings.font]);
  root.style.setProperty('--text-scale', String(SCALES[settings.size]));
  root.style.setProperty('--content-width', WIDTHS[settings.width]);
}
