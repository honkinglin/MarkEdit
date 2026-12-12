// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT_SETTINGS, applyTextSettings, parseTextSettings } from './textSettings';

describe('text settings', () => {
  it('reads stored values and ignores unknown ones', () => {
    expect(parseTextSettings(undefined)).toEqual(DEFAULT_TEXT_SETTINGS);
    expect(parseTextSettings({ font: 'serif', size: 'huge', width: 'wide' })).toEqual({
      font: 'serif',
      size: 'default',
      width: 'wide',
    });
  });

  it('sets CSS variables', () => {
    const root = document.createElement('div');
    applyTextSettings({ font: 'sans', size: 'large', width: 'narrow' }, root);
    expect(root.style.getPropertyValue('--text-scale')).toBe('1.15');
    expect(root.style.getPropertyValue('--content-width')).toBe('660px');
    expect(root.style.getPropertyValue('--editor-font')).toContain('system-ui');
  });
});
