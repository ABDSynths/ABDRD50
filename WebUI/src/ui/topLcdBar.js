import { createLcdPanel } from '@abdsynths/shared/components';
import { LA50_PARAM_SPECS, mountLa50HeaderControls } from '@abdsynths/shared/components/synth-engines';
import { formatDisplayLines, formatKitValue, kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

const LCD_MENU_KEYS = ['lcd.presets', 'lcd.upperTvf', 'lcd.upperTva', 'lcd.chorusRev', 'lcd.panicAll'];
const LCD_SUB_KEYS = [
  [],
  ['lcd.cutoff', 'lcd.reso', 'lcd.envDepth'],
  ['lcd.attack', 'lcd.release', 'lcd.ulBalance'],
  ['lcd.chorus', 'lcd.reverb', 'lcd.volume'],
  [],
];

function localizeLcdMenu(menuModel) {
  menuModel.forEach((item, i) => {
    if (!item) return;
    if (LCD_MENU_KEYS[i]) item.label = t(LCD_MENU_KEYS[i]);
    item.sub?.forEach((sub, j) => { const key = LCD_SUB_KEYS[i]?.[j]; if (key) sub.label = t(key); });
  });
  return menuModel;
}

function buildLcdMenu(bridge) {
  const presets = (bridge?.getFactoryPresets?.() || []).map((p) => p.name);
  return localizeLcdMenu([
    { label: '', sub: presets.map((name, idx) => ({ label: name.slice(0, 18), type: 'action', paramId: `PRESET:${idx}` })) },
    { label: '', sub: [
      { label: '', paramId: 'u.p1.tvfCutoff' }, { label: '', paramId: 'u.p1.tvfResonance' }, { label: '', paramId: 'u.p1.tvfEnvDepth' },
    ] },
    { label: '', sub: [
      { label: '', paramId: 'u.p1.tvaEnv.t0' }, { label: '', paramId: 'u.p1.tvaEnv.t4' }, { label: '', paramId: 'upperBalance' },
    ] },
    { label: '', sub: [
      { label: '', paramId: 'u.chorusBalance' }, { label: '', paramId: 'reverbBalance' }, { label: '', paramId: 'totalVolume' },
    ] },
    { label: '', type: 'action', paramId: 'PANIC' },
  ]);
}

function resolveLcdSpec(paramId) {
  const id = String(paramId || '');
  const base = id.replace(/^(?:u|l)\./, '').replace(/^(?:p1|p2)\./, '');
  if (LA50_PARAM_SPECS[base]) return LA50_PARAM_SPECS[base];
  if (LA50_PARAM_SPECS[id]) return LA50_PARAM_SPECS[id];
  if (base === 'tvaEnv.t0' || base === 'tvaEnv.t4') return { min: 0, max: 100, defaultValue: 0, intStep: true };
  return null;
}

export function mountTopLcdBar(hostEl, bridge, callbacks = {}) {
  if (!hostEl) return null;
  const bar = document.createElement('div');
  bar.className = 'd50-top-lcd-bar';

  const leftSlot = document.createElement('div');
  leftSlot.className = 'd50-lcd-left';

  const lcdHost = document.createElement('div');
  lcdHost.className = 'd50-lcd-console';
  lcdHost.setAttribute('aria-live', 'polite');

  const actionsStack = document.createElement('div');
  actionsStack.className = 'd50-lcd-actions-stack';

  const voicesSlot = document.createElement('div');
  voicesSlot.className = 'd50-lcd-voices';

  const centerGroup = document.createElement('div');
  centerGroup.className = 'd50-lcd-center';
  centerGroup.append(lcdHost, actionsStack, voicesSlot);

  const navGroup = document.createElement('div');
  navGroup.className = 'd50-lcd-ops';
  const hdrCtrls = mountLa50HeaderControls(navGroup, bridge, {});
  bar.append(leftSlot, centerGroup, navGroup);
  hostEl.appendChild(bar);

  const menuModel = buildLcdMenu(bridge);
  let lastMenuPresetCount = (bridge.getFactoryPresets?.() || []).length;
  const syncMenuPresets = () => {
    const curPresets = (bridge.getFactoryPresets?.() || []).map((p) => p.name);
    if (curPresets.length === lastMenuPresetCount) return;
    lastMenuPresetCount = curPresets.length;
    menuModel[0].sub = curPresets.map((name, idx) => ({ label: name.slice(0, 18), type: 'action', paramId: `PRESET:${idx}` }));
  };
  let busState = null;
  const lcd = createLcdPanel(lcdHost, {
    menu: menuModel,
    lines: 2,
    widthChars: 18,
    idle: () => {
      if (busState && busState.kind !== 'idle') {
        const lines = formatDisplayLines(busState);
        return [
          String(lines.top || lines.mid || '').slice(0, 18),
          String(lines.bot || lines.mid || '').slice(0, 18),
        ];
      }
      const curPresets = bridge.getFactoryPresets?.() || [];
      const idx = bridge.getPresetIndex?.() ?? 0;
      const total = Math.max(1, curPresets.length);
      return [`D-50 P${String(idx + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}`, (bridge.getPresetName?.() || 'Fantasia').slice(0, 18)];
    },
    editValue: (item) => {
      const sp = resolveLcdSpec(item?.paramId);
      const val = bridge.getParam?.(item?.paramId) ?? sp?.defaultValue ?? 0;
      return sp ? formatKitValue(sp, val) : String(Math.round(val * 100) / 100);
    },
    hooks: {
      onEdit: (paramId, delta) => {
        const sp = resolveLcdSpec(paramId);
        if (!sp || !delta) return;
        const cur = bridge.getParam?.(paramId) ?? sp.defaultValue ?? 0;
        const next = sp.intStep
          ? Math.max(sp.min ?? 0, Math.min(sp.max ?? 127, Math.round(cur + delta)))
          : kitNormToRaw(sp, Math.max(0, Math.min(1, kitSpecToNorm(sp, cur) + delta * 0.02)));
        bridge.setParam?.(paramId, next);
        lcd.repaint?.();
      },
      onAction: (item) => {
        const pid = String(item?.paramId || item || '');
        if (pid === 'PANIC') bridge.allNotesOff?.();
        else if (pid.startsWith('PRESET:')) void bridge.loadFactoryPreset?.(Number(pid.split(':')[1]) || 0);
      },
    },
  });

  const stepPreset = (delta) => {
    const curPresets = bridge.getFactoryPresets?.() || [];
    if (!curPresets.length) return;
    const cur = bridge.getPresetIndex?.() ?? 0;
    void bridge.loadFactoryPreset?.((cur + delta + curPresets.length) % curPresets.length);
    lcd.repaint?.();
  };

  const mkBtn = (label, ariaLabel, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-engine-btn'; b.textContent = label;
    if (ariaLabel) { b.title = ariaLabel; b.setAttribute('aria-label', ariaLabel); }
    b.addEventListener('click', onClick); navGroup.appendChild(b);
    return b;
  };
  const prevBtn = mkBtn('<', t('lcd.prev'), () => stepPreset(-1));
  const nextBtn = mkBtn('>', t('lcd.next'), () => stepPreset(1));
  const initBtn = mkBtn(t('lcd.init'), t('navbar.initPatch'), () => callbacks.onAction?.('initPatch'));
  const upperBtn = mkBtn(t('lcd.upper'), t('lcd.upper'), () => callbacks.onAction?.('toneUpper'));
  const lowerBtn = mkBtn(t('lcd.lower'), t('lcd.lower'), () => callbacks.onAction?.('toneLower'));
  const fxBtn = mkBtn(t('lcd.fx'), t('lcd.fx'), () => callbacks.onAction?.('tabFx'));
  const vectorBtn = mkBtn(t('lcd.vector'), t('lcd.vector'), () => callbacks.onAction?.('tabVector'));
  const syxBtn = mkBtn(t('lcd.syx'), t('lcd.syx'), () => callbacks.onAction?.('openUnifiedBankManager'));
  const panicBtn = mkBtn(t('lcd.panic'), t('lcd.panic'), () => bridge.allNotesOff?.());
  const rndBtn = mkBtn(t('lcd.rnd'), t('lcd.rnd'), () => callbacks.onAction?.('randomize'));
  const btnLabels = [
    [prevBtn, null, 'lcd.prev'], [nextBtn, null, 'lcd.next'], [initBtn, 'lcd.init', 'navbar.initPatch'],
    [upperBtn, 'lcd.upper', 'lcd.upper'], [lowerBtn, 'lcd.lower', 'lcd.lower'], [fxBtn, 'lcd.fx', 'lcd.fx'],
    [vectorBtn, 'lcd.vector', 'lcd.vector'], [syxBtn, 'lcd.syx', 'lcd.syx'], [panicBtn, 'lcd.panic', 'lcd.panic'], [rndBtn, 'lcd.rnd', 'lcd.rnd'],
  ];
  const localizeButtons = () => btnLabels.forEach(([btn, textKey, titleKey]) => {
    if (textKey) btn.textContent = t(textKey);
    const title = t(titleKey); btn.title = title; btn.setAttribute('aria-label', title);
  });
  localizeButtons();

  const syncToneButtons = (activeTone = 'u') => {
    upperBtn.setAttribute('aria-pressed', String(activeTone !== 'l'));
    lowerBtn.setAttribute('aria-pressed', String(activeTone === 'l'));
  };
  syncToneButtons('u');

  const unsubBus = callbacks.displayBus?.subscribe?.((state) => {
    busState = state;
    if (lcd?.machine?.state === 'idle') lcd.repaint?.();
  });

  return {
    el: bar,
    lcd,
    syncToneButtons,
    mountTelemetry({ gateEl, compareBtn, voiceLedsEl } = {}) {
      if (gateEl) leftSlot.appendChild(gateEl);
      actionsStack.replaceChildren(...[compareBtn].filter(Boolean));
      voicesSlot.replaceChildren(...[voiceLedsEl].filter(Boolean));
    },
    sync() { syncMenuPresets(); lcd?.repaint?.(); hdrCtrls?.sync(); },
    setLocale() {
      localizeLcdMenu(menuModel);
      localizeButtons();
      lcd?.machine?.setMenu?.(menuModel);
      lcd?.repaint?.();
    },
    destroy() { unsubBus?.(); hdrCtrls?.destroy(); lcd?.destroy?.(); bar.remove(); },
  };
}
