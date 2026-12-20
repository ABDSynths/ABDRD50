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
import { t } from '../i18n/index.js';

export function buildD50NavMenus({ bulkEnabled = false } = {}) {
  return [
    {
      name: 'File',
      nameEs: 'Archivo',
      items: [
        { label: 'Init Patch', labelEs: 'Inicializar Patch', action: 'initPatch', shortcut: 'Ctrl+N' },
        {
          label: 'Import',
          labelEs: 'Importar',
          submenu: [
            { label: 'Import .syx Patch / Bank...', labelEs: 'Importar Patch / Banco .syx...', action: 'importSyx' },
          ],
        },
        {
          label: 'Export',
          labelEs: 'Exportar',
          submenu: [
            { label: 'Export Current Patch (.syx)', labelEs: 'Exportar Patch Actual (.syx)', action: 'exportSyx' },
          ],
        },
        { separator: true },
        { label: 'Bank Manager (CAS)...', labelEs: 'Gestor de Bancos (CAS)...', action: 'openUnifiedBankManager', shortcut: 'Ctrl+B' },
        { label: 'Workspace Backup...', labelEs: 'Copia de Seguridad Workspace...', action: 'openWorkspaceBackup' },
        { separator: true },
        { label: 'Factory Reset', labelEs: 'Restaurar Fábrica', action: 'factoryReset' },
      ],
    },
    {
      name: 'Edit',
      nameEs: 'Editar',
      items: [
        { label: 'Undo', labelEs: 'Deshacer', action: 'undo', shortcut: 'Ctrl+Z' },
        { label: 'Redo', labelEs: 'Rehacer', action: 'redo', shortcut: 'Ctrl+Y' },
        { separator: true },
        { label: 'Compare A/B', labelEs: 'Compare A/B', action: 'compare', shortcut: 'Ctrl+Shift+B' },
        { label: 'Randomize Patch', labelEs: 'Aleatorizar Sonido', action: 'randomize', shortcut: 'Ctrl+Shift+R' },
        { separator: true },
        { label: 'Panic (All Notes Off)', labelEs: 'Panic (All Notes Off)', action: 'panic', shortcut: 'Ctrl+Q' },
      ],
    },
    {
      name: 'Tools',
      nameEs: 'Herramientas',
      items: [
        buildStandardHardwareSubmenu({
          deviceLabel: 'D-50',
          bulkEnabled,
          deviceModes: [
            { label: 'Send D-50 DT1 Patch Dump', labelEs: 'Enviar Volcado D-50 DT1', action: 'sendD50Dt1' },
            { label: 'Request D-50 Patch (RQ1)', labelEs: 'Solicitar Patch D-50 (RQ1)', action: 'requestD50Rq1' },
          ],
        }),
        { separator: true },
        { label: 'Arpeggiator (Groove)...', labelEs: 'Arpegiador (Groove)...', action: 'openArpeggiator', shortcut: 'Ctrl+Shift+A' },
        { label: 'Chord Memory...', labelEs: 'Memoria de Acordes (Chord)...', action: 'openChordMemory', shortcut: 'Ctrl+Shift+C' },
        { label: 'Piano Roll (Sequencer)...', labelEs: 'Piano Roll (Secuenciador)...', action: 'openPianoRoll', shortcut: 'Ctrl+P' },
        { label: '16 Pads (MPC 4x4)...', labelEs: 'Matriz 16 Pads (MPC 4x4)...', action: 'openMpcPads', shortcut: 'Ctrl+Shift+P' },
        { label: 'MIDI Effects (6 Modules)...', labelEs: 'Efectos MIDI (6 Módulos)...', action: 'openMidiEffects', shortcut: 'Ctrl+Shift+M' },
        { label: 'FX Topology & Routing...', labelEs: 'Topología y Enrutado FX...', action: 'openFxTopology' },
        { separator: true },
        { label: 'Diagnostic Probe', labelEs: 'Sonda de Diagnóstico', action: 'diagnosticProbe' },
        { label: 'Live SysEx Inspector', labelEs: 'Inspector SysEx en Vivo', action: 'sysexInspector', shortcut: 'Ctrl+I' },
        { label: 'Performance Deck', labelEs: 'Performance Deck', action: 'perfDeck' },
        { separator: true },
        { label: 'Audio & MIDI Settings', labelEs: 'Ajustes Audio y MIDI', action: 'audioMidiSettings', shortcut: 'Ctrl+,' },
      ],
    },
    buildStandardViewMenu({ toggleKeyboard: true }),
    buildStandardHelpMenu({ aboutLabel: 'About ABDRD50...', aboutLabelEs: 'Acerca de ABDRD50...' }),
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
  hwPill.pillEl.title = 'Detect Roland D-50 / D-550 (MIDI SysEx)';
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
  routeGroup.setAttribute('aria-label', 'MIDI Route');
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
