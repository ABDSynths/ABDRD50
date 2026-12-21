import {
  CompactStereoVu,
  NAV_REDO_SVG,
  NAV_UNDO_SVG,
  buildStandardHardwareSubmenu,
  buildStandardHelpMenu,
  buildStandardViewMenu,
  createKitStatusPill,
  createMidiActivityLed,
} from '@abdsynths/shared/components';
import { EN, ES, t } from '../i18n/index.js';

const readKey = (dict, key) => key.split('.').reduce((cur, part) => cur?.[part], dict);

export function buildD50NavMenus({ bulkEnabled = false } = {}) {
  const pair = (key) => ({ label: t(key), labelEs: readKey(ES, key), labelEn: readKey(EN, key) });
  const menuNames = (key) => ({ name: t(key), nameEs: readKey(ES, key), nameEn: readKey(EN, key) });
  return [
    {
      ...menuNames('navbar.menuFile'),
      items: [
        { ...pair('navbar.initPatch'), action: 'initPatch', shortcut: 'Ctrl+N' },
        {
          ...pair('navbar.importMenu'),
          submenu: [{ ...pair('navbar.importSyx'), action: 'importSyx' }],
        },
        {
          ...pair('navbar.exportMenu'),
          submenu: [
            { ...pair('navbar.exportSyx'), action: 'exportSyx' },
            { ...pair('navbar.exportBankSyx'), action: 'exportBankSyx' },
          ],
        },
        { separator: true },
        { ...pair('navbar.bankManager'), action: 'openUnifiedBankManager', shortcut: 'Ctrl+B' },
        { ...pair('navbar.workspaceBackup'), action: 'openWorkspaceBackup' },
        { separator: true },
        { ...pair('navbar.factoryReset'), action: 'factoryReset' },
      ],
    },
    {
      ...menuNames('navbar.menuEdit'),
      items: [
        { ...pair('navbar.undo'), action: 'undo', shortcut: 'Ctrl+Z' },
        { ...pair('navbar.redo'), action: 'redo', shortcut: 'Ctrl+Y' },
        { separator: true },
        { ...pair('navbar.compare'), action: 'compare', shortcut: 'Ctrl+Shift+B' },
        { ...pair('navbar.randomize'), action: 'randomize', shortcut: 'Ctrl+Shift+R' },
        { ...pair('navbar.midiLearn'), action: 'midiLearn', shortcut: 'Ctrl+M' },
        { separator: true },
        { ...pair('navbar.panic'), action: 'panic', shortcut: 'Ctrl+Q' },
      ],
    },
    {
      ...menuNames('navbar.menuTools'),
      items: [
        buildStandardHardwareSubmenu({
          deviceLabel: 'D-50',
          bulkEnabled,
          deviceModes: [
            { ...pair('modals.sendDt1'), action: 'sendD50Dt1' },
            { ...pair('navbar.requestD50Rq1'), action: 'requestD50Rq1' },
          ],
        }),
        { separator: true },
        { ...pair('navbar.arpeggiator'), action: 'openArpeggiator', shortcut: 'Ctrl+Shift+A' },
        { ...pair('navbar.chordMemory'), action: 'openChordMemory', shortcut: 'Ctrl+Shift+C' },
        { ...pair('navbar.pianoRoll'), action: 'openPianoRoll', shortcut: 'Ctrl+P' },
        { ...pair('navbar.mpcPads'), action: 'openMpcPads', shortcut: 'Ctrl+Shift+P' },
        { ...pair('navbar.midiEffects'), action: 'openMidiEffects', shortcut: 'Ctrl+Shift+M' },
        { ...pair('navbar.fxTopology'), action: 'openFxTopology' },
        { separator: true },
        { ...pair('navbar.diagnosticProbe'), action: 'diagnosticProbe' },
        { ...pair('navbar.sysexInspector'), action: 'sysexInspector', shortcut: 'Ctrl+I' },
        { ...pair('navbar.midiMonitor'), action: 'openMidiMonitor', shortcut: 'Ctrl+Shift+L' },
        { ...pair('navbar.perfDeck'), action: 'perfDeck' },
        { separator: true },
        { ...pair('navbar.audioMidiSettings'), action: 'audioMidiSettings', shortcut: 'Ctrl+,' },
      ],
    },
    buildStandardViewMenu({ toggleKeyboard: true }),
    buildStandardHelpMenu({ aboutLabel: readKey(EN, 'navbar.aboutTitle'), aboutLabelEs: readKey(ES, 'navbar.aboutTitle') }),
  ];
}

export function createNavRightHud(polarity, locale, cb = {}) {
  const el = document.createElement('div');
  el.className = 'd50-nav-hud';

  const hwPill = createKitStatusPill(el, { label: 'HW', value: t('hud.hwScan'), hasLed: true, lit: false });
  hwPill.pillEl.classList.add('d50-clickable-pill');
  hwPill.pillEl.setAttribute('role', 'button');
  hwPill.pillEl.setAttribute('tabindex', '0');
  hwPill.pillEl.dataset.el = 'hw-scan';
  hwPill.pillEl.dataset.navPriority = '5';
  hwPill.pillEl.title = t('hud.hwTitle');
  hwPill.pillEl.addEventListener('click', () => cb.onScanHardware?.());
  hwPill.pillEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cb.onScanHardware?.(); } });

  const audioPill = createKitStatusPill(el, { label: 'WASM', value: t('hud.audioIdle'), hasLed: true, lit: false });
  audioPill.pillEl.classList.add('d50-audio-pill', 'd50-clickable-pill');
  audioPill.pillEl.setAttribute('role', 'button');
  audioPill.pillEl.setAttribute('tabindex', '0');
  audioPill.pillEl.dataset.el = 'audio-enable';
  audioPill.pillEl.dataset.navPriority = '6';
  audioPill.pillEl.addEventListener('click', () => cb.onInitAudio?.());
  audioPill.pillEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cb.onInitAudio?.(); } });

  const voicesPill = createKitStatusPill(el, { label: t('hud.voices'), value: '0/16', hasLed: false, lit: true });
  voicesPill.pillEl.dataset.navPriority = '1';

  const vuHost = document.createElement('div');
  vuHost.className = 'd50-hud-vu';
  vuHost.dataset.navPriority = '4';
  el.appendChild(vuHost);
  const vuMeter = new CompactStereoVu(vuHost, { showModal: true, title: 'Stereo VU' });

  const midiLed = createMidiActivityLed(el, { label: t('hud.midi'), holdMs: 90, ariaLabel: t('hud.midi') });
  midiLed.element.dataset.navPriority = '4';

  const routeGroup = document.createElement('div');
  routeGroup.className = 'd50-route-group';
  routeGroup.setAttribute('role', 'group');
  routeGroup.setAttribute('aria-label', t('hud.midiRoute'));
  routeGroup.dataset.navPriority = '3';
  const routeBtns = {};
  for (const mode of ['int', 'ext', 'both']) {
    const rb = document.createElement('button');
    rb.type = 'button';
    rb.className = 'd50-route-btn';
    rb.textContent = mode === 'int' ? 'INT' : (mode === 'ext' ? 'EXT' : 'A+B');
    rb.setAttribute('aria-pressed', mode === 'int' ? 'true' : 'false');
    rb.addEventListener('click', () => cb.onRouteMode?.(mode));
    routeBtns[mode] = rb;
    routeGroup.appendChild(rb);
  }
  el.appendChild(routeGroup);

  const makeBtn = (dataEl, priority, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'abd-engine-btn';
    b.dataset.el = dataEl;
    b.dataset.navPriority = priority;
    b.addEventListener('click', onClick);
    return b;
  };
  const undoBtn = makeBtn('undo-btn', '4', () => cb.onUndo?.());
  undoBtn.disabled = true; undoBtn.innerHTML = NAV_UNDO_SVG; undoBtn.setAttribute('aria-label', t('navbar.undo'));
  const redoBtn = makeBtn('redo-btn', '3', () => cb.onRedo?.());
  redoBtn.disabled = true; redoBtn.innerHTML = NAV_REDO_SVG; redoBtn.setAttribute('aria-label', t('navbar.redo'));
  const midiBtn = makeBtn('audio-midi-btn', '5', () => cb.onOpenAudioMidi?.());
  midiBtn.textContent = 'MIDI';
  const themeBtn = makeBtn('theme-toggle', '3', () => cb.onToggleTheme?.());
  themeBtn.textContent = polarity === 'dark' ? t('hud.light') : t('hud.dark');
  const langBtn = makeBtn('locale-toggle', '2', () => cb.onToggleLocale?.());
  langBtn.textContent = String(locale || 'es').toUpperCase();
  el.append(undoBtn, redoBtn, midiBtn, themeBtn, langBtn);

  return {
    el, vuMeter, voicesPill, midiLed,
    setRouteMode(mode) { for (const [k, btn] of Object.entries(routeBtns)) btn.setAttribute('aria-pressed', k === mode ? 'true' : 'false'); },
    setHardwareStatus(st = {}) {
      hwPill.setLit(Boolean(st.connected));
      hwPill.setValue(st.scanning ? '...' : (st.connected ? (st.portName || 'D-50').slice(0, 12) : t('hud.hwScan')));
    },
    setHistoryStatus(st = {}) { undoBtn.disabled = !st.canUndo; redoBtn.disabled = !st.canRedo; },
    pulseMidi() { midiLed.pulse?.('tx'); },
    setAudioStatus(status, detail) {
      const ready = status === 'ready';
      audioPill.setLit(ready);
      audioPill.setValue(ready ? (detail || t('hud.audioReady')) : t('hud.audioIdle'));
    },
    setPolarity(pol) { themeBtn.textContent = pol === 'dark' ? t('hud.light') : t('hud.dark'); },
    setLocale(loc) { langBtn.textContent = String(loc || 'es').toUpperCase(); },
    destroy() { vuMeter.destroy?.(); midiLed.destroy?.(); el.remove(); },
  };
}
