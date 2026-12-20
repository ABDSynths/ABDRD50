import {
  DEFAULT_STORAGE_KEY,
  SHARED_EN,
  SHARED_ES,
  createSynthI18n,
  deepMergeLocales,
} from '@abdsynths/shared/i18n';
import enLocal from './en.js';
import esLocal from './es.js';

export const EN = deepMergeLocales(SHARED_EN, enLocal);
export const ES = deepMergeLocales(SHARED_ES, esLocal);

const i18n = createSynthI18n({
  locales: { en: enLocal, es: esLocal },
  defaultLocale: 'es',
  storageKey: DEFAULT_STORAGE_KEY,
  detectBrowserLocale: false,
});
i18n.initI18n();

export function initI18n(locale) {
  if (locale === 'en' || locale === 'es') i18n.setLocale(locale);
  const next = i18n.getLocale();
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = next;
  }
  return next;
}

export const getLocale = () => i18n.getLocale();
export const t = (key, vars) => i18n.t(key, vars);
export const onLocaleChange = (fn) => i18n.onLocaleChange(fn);
