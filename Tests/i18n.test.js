import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { collectLocaleKeys } from '@abdsynths/shared/i18n';
import { EN, ES, getLocale, initI18n, t } from '../WebUI/src/i18n/index.js';
import enLocal from '../WebUI/src/i18n/en.js';
import { buildD50NavMenus } from '../WebUI/src/ui/navBarSetup.js';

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

  it('localizes every navbar label from the locale files without dead keys', () => {
    const findAction = (menus, action) => {
      for (const menu of menus) {
        for (const item of menu.items || []) {
          if (item.action === action) return item;
          const nested = item.submenu ? findAction([{ items: item.submenu }], action) : null;
          if (nested) return nested;
        }
      }
      return null;
    };
    initI18n('en');
    const en = buildD50NavMenus({ bulkEnabled: true });
    expect(en[0].name).toBe('File');
    expect(findAction(en, 'initPatch').label).toBe('Init Patch');
    expect(findAction(en, 'openMidiEffects').label).toBe('MIDI Effects (6 Modules)...');
    initI18n('es');
    const es = buildD50NavMenus({ bulkEnabled: true });
    expect(es[0].name).toBe('Archivo');
    expect(findAction(es, 'initPatch').label).toBe('Inicializar Patch');
    expect(findAction(es, 'openMidiEffects').label).toBe('Efectos MIDI (6 Módulos)...');

    const root = path.resolve(__dirname, '..', 'WebUI', 'src');
    const source = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.js')) source.push(fs.readFileSync(full, 'utf8'));
      }
    };
    walk(root);
    const allSource = source.join('\n');
    for (const key of Object.keys(enLocal.navbar)) {
      expect(allSource.includes(`navbar.${key}`), `navbar.${key} is unused`).toBe(true);
    }
  });
});
