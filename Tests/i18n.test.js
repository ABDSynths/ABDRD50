import { describe, expect, it } from 'vitest';
import { collectLocaleKeys } from '@abdsynths/shared/i18n';
import { EN, ES, getLocale, initI18n, t } from '../WebUI/src/i18n/index.js';

describe('ABDRD50 I18n Parity (ES / EN)', () => {
  it('has identical key sets in EN and ES without empty strings', () => {
    const enKeys = collectLocaleKeys(EN).sort();
    const esKeys = collectLocaleKeys(ES).sort();
    expect(enKeys).toEqual(esKeys);
    for (const k of enKeys) {
      initI18n('en');
      expect(String(t(k)).trim().length, `EN key ${k} is empty`).toBeGreaterThan(0);
      initI18n('es');
      expect(String(t(k)).trim().length, `ES key ${k} is empty`).toBeGreaterThan(0);
    }
  });

  it('syncs document.documentElement.lang and switches locales dynamically', () => {
    expect(initI18n('en')).toBe('en');
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(t('navbar.initPatch')).toBe('Init Patch');

    expect(initI18n('es')).toBe('es');
    expect(getLocale()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(t('navbar.initPatch')).toBe('Inicializar Patch');
  });

  it('preserves universal audio/MIDI acronyms untranslated', () => {
    initI18n('es');
    expect(t('hud.midi')).toBe('MIDI');
    expect(t('navbar.compare')).toBe('Compare A/B');
    expect(t('navbar.panic')).toBe('Panic (All Notes Off)');
    expect(t('lcd.fx')).toBe('FX');
  });
});
