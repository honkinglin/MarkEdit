import { en } from './en';

export type Locale = 'en' | 'zh';
export const LOCALE_STORAGE_KEY = 'markedit:locale';
// Only English ships in the initial bundle; other catalogs load on demand.
const catalogs: Partial<Record<Locale, typeof en>> = { en };

/** Loads a language's strings; call (and await) before activating it. */
export async function loadLocale(next: Locale) {
  if (!catalogs[next]) catalogs[next] = (await import('./zh')).zh;
}

export let locale: Locale = 'en';

export function activateLocale(next: Locale) {
  locale = next;
}

export function getSavedLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export function persistLocale(next: Locale) {
  activateLocale(next);
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // The language change still applies for this session when storage is unavailable.
  }
}

export const messages: typeof en = new Proxy(en, {
  get(_target, property, receiver) {
    return Reflect.get(catalogs[locale] ?? en, property, receiver);
  },
});
