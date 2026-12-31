import '@abdsynths/midi-keyb/keyboard.css';
import '@abdsynths/shared/styles';
import './styles/d50-standalone.css';

import { createNoticeService } from '@abdsynths/shared/components/NoticeService/index.js';
import { createStandaloneSynthShell } from '@abdsynths/shared/components/UnitKit/unitStandaloneShell.js';
import { createThemeManager } from '@abdsynths/shared/components/Theme/ThemeManager.js';
import { getThemeFamily } from '@abdsynths/shared/components/Theme/themeCatalog.js';
import rolandD50Contract from '@abdsynths/shared/contracts/roland_d50.json';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { createLa50EnginePanel } from '@abdsynths/shared/components/SynthEngines/LinearArithmetic/La50EnginePanel.js';
import { createDisplayStateBus } from '@abdsynths/shared/components/LcdDisplay/displayStateBus.js';
import { createD50Bridge } from './bridge/d50Bridge.js';
import { createD50HardwareDiscovery } from './bridge/d50HardwareDiscovery.js';
import { getLocale, initI18n, t } from './i18n/index.js';
import { buildD50NavMenus, createNavRightHud } from './ui/navBarSetup.js';
import { mountTopLcdBar } from './ui/topLcdBar.js';
import { D50_STANDALONE_UNIT_ID, createD50BlockDrawer } from './ui/drawerSetup.js';
import { createD50ToolsController } from './ui/d50ToolsController.js';
import { createD50FxRackController } from './ui/d50FxRack.js';
import { createD50ToolsModals } from './ui/toolsModals.js';
import { createD50PatchHistory } from './ui/patchHistory.js';
import { attachD50FileDrop, createD50SettingsController } from './ui/settingsWiring.js';
import { mountStandaloneKeyboard } from './ui/keyboardMount.js';
import { prepareNativeWorkspace } from './ui/workspaceFlow.js';
import { createD50MenuActionHandler } from './ui/menuActions.js';
import { createD50MidiLearn } from './ui/midiLearn.js';
import { createD50CompareController } from './ui/d50Randomize.js';
import { bindD50StandaloneSubscriptions } from './ui/standaloneSubscriptions.js';

export async function mountStandaloneD50(rootEl, options = {}) {
  const bridge = options.bridge || createD50Bridge({ autoStart: false });
  let locale = initI18n(options.locale || getLocale());
  const storageDriver = createWorkspaceStorageDriver({});
  const workspaceGate = await prepareNativeWorkspace({ bridge, storageDriver, locale, synthName: 'ABDRD50' });
  if (bridge.isNative && workspaceGate?.configured !== true) return null;
  const midiLearn = createD50MidiLearn(bridge, { getLocale: () => locale });

  const themeMgr = createThemeManager({ defaultFamily: 'd50', familyStorageKey: 'abdrd50.themeFamily', schemeStorageKey: 'abdrd50.polarity' });
  let polarity = options.initialPolarity || 'dark';
  if (typeof localStorage !== 'undefined' && !localStorage.getItem('abdrd50.polarity')) themeMgr.setScheme(polarity);
  else polarity = themeMgr.getRenderedScheme();
  let activeFamily = themeMgr.getFamily();
  const displayBus = createDisplayStateBus({ idleTitle: bridge.getPresetName?.() || 'Fantasia' });
  const compareCtrl = createD50CompareController(bridge, displayBus);
  let panel = null; let shell = null; let kbd = null; let topLcd = null; let compareBtn = null; let notices = null;
  const blockDrawer = createD50BlockDrawer(bridge, () => locale, () => panel?.syncFromBridge());
  const toolsModals = createD50ToolsController(bridge, () => locale);
  const fxRack = createD50FxRackController(bridge, () => locale);
  const hwDiscovery = createD50HardwareDiscovery(bridge); const tools = createD50ToolsModals(bridge);
  const settings = createD50SettingsController(bridge, {
    getLocale: () => locale, getPolarity: () => polarity, getFamily: () => activeFamily,
    hasHardwareOut: () => Boolean(hwDiscovery.getStatus?.().connected && hwDiscovery.getStatus?.().outPortIndex > 0),
    onMidiIn: (data, port) => midiLearn.handleMidiBytes(data, port?.name) === true,
    onLocaleChange: setLocaleAll, onSchemeChange: (sch) => applyThemeFamilyAndPolarity(activeFamily, sch), onThemeFamilyChange: (fam) => applyThemeFamilyAndPolarity(fam, polarity),
  });
  let patchHistory = null; let hardwareReady = false;
  const setNavMenus = () => shell?.navBar?.setMenus?.(buildD50NavMenus({ bulkEnabled: hardwareReady }));
  const hud = createNavRightHud(polarity, locale, {
    onUndo: () => patchHistory?.undo(), onRedo: () => patchHistory?.redo(),
    onInitAudio: () => { void bridge.initAudio(); }, onOpenAudioMidi: () => { void settings.open(); },
    onRouteMode: (mode) => { bridge.setRouteMode(mode); hud.setRouteMode(mode); },
    onScanHardware: () => {
      void import('@abdsynths/shared/components/BankManager/index.js').then(({ openHardwareMidiModal }) => openHardwareMidiModal({ contracts: [rolandD50Contract], locale, onStatusChange: (st) => { hud.setHardwareStatus({ connected: Boolean(st?.connected), portName: st?.deviceName || '' }); hardwareReady = Boolean(st?.connected); setNavMenus(); } }));
      void hwDiscovery.scan();
    },
    onToggleTheme: () => applyThemeFamilyAndPolarity(activeFamily, polarity === 'dark' ? 'light' : 'dark'),
    onToggleLocale: () => setLocaleAll(locale === 'es' ? 'en' : 'es'),
  });
  patchHistory = createD50PatchHistory(bridge, {
    onRestored: () => { panel?.syncFromBridge(); topLcd?.sync(); blockDrawer.sync(); },
    onStatus: (st) => hud.setHistoryStatus(st),
  });
  function applyThemeFamilyAndPolarity(nextFam, nextPol) {
    if (nextFam) themeMgr.setFamily(nextFam);
    if (nextPol === 'light' || nextPol === 'dark') themeMgr.setScheme(nextPol);
    activeFamily = themeMgr.getFamily(); polarity = themeMgr.getRenderedScheme();
    const id = themeMgr.apply(polarity);
    if (shell) { shell.themeFamily = activeFamily; shell.applyTheme(id); }
    hud.setPolarity(polarity);
    shell?.navBar?.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
  }

  function setLocaleAll(nextLoc) {
    locale = initI18n(nextLoc);
    hud.setLocale(locale); panel?.setLocale(locale); topLcd?.setLocale(locale); blockDrawer.setLocale(locale); kbd?.setLocale?.(locale); toolsModals.setLocale?.(locale); fxRack.setLocale?.(locale);
    if (compareBtn) compareBtn.textContent = t('navbar.compare');
    if (shell?.navBar) {
      shell.navBar.setLocale(locale); setNavMenus();
      shell.navBar.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
    }
  }
  const handleMenuAction = createD50MenuActionHandler({
    bridge, getPanel: () => panel, getTopLcd: () => topLcd, getCompareBtn: () => compareBtn, compareCtrl,
    getActiveFamily: () => activeFamily, getPolarity: () => polarity, getLocale: () => locale,
    applyThemeFamilyAndPolarity, setLocaleAll, hwDiscovery, tools, toolsModals, fxRack, settings, patchHistory,
    openUnifiedBankModal: (opts) => import('./ui/bankSetup.js').then((m) => m.openD50UnifiedBankModal(opts)), getNotices: () => notices, midiLearn,
  });

  const BRAND = { title: 'ABDRD50', subtitle: 'ROLAND D-50 LINEAR ARITHMETIC' };
  const initFm = getThemeFamily(activeFamily) || getThemeFamily('d50');
  shell = createStandaloneSynthShell(rootEl, {
    unitId: D50_STANDALONE_UNIT_ID, themeFamily: activeFamily,
    initialTheme: polarity === 'light' ? initFm.lightId : initFm.darkId, initialPolarity: polarity, viewMode: 'unified',
    navBar: {
      brand: BRAND, brandPosition: 'tabs',
      locale, menus: buildD50NavMenus(), rightSlot: hud.el, enableGlobalShortcuts: true,
      activeValues: { setThemeFamily: activeFamily, switchLocale: locale },
      aboutDialog: { appName: t('navbar.aboutTitle'), subtitle: t('navbar.aboutSubtitle'), version: '0.1.1', repo: 'ABDSynths/ABDRD50', imageSrc: './assets/models/roland-d50.webp' },
      onAction: handleMenuAction,
    },
    onThemeChange: (id, pol) => { document.body?.setAttribute('data-theme', id); hud.setPolarity(pol); },
  });
  applyThemeFamilyAndPolarity(activeFamily, polarity);
  shell.bodyEl.classList.add('d50-body', 'abd-theme-bg', 'abd-theme-bg--metallic');
  topLcd = mountTopLcdBar(shell.topStripEl, bridge, { onAction: handleMenuAction, displayBus });
  notices = createNoticeService({ host: shell.topStripEl, t });
  const cleanupDrop = attachD50FileDrop(shell.bodyEl, bridge, notices);
  panel = createLa50EnginePanel(shell.bodyEl, bridge, {
    unitId: D50_STANDALONE_UNIT_ID, brand: BRAND, locale, showHeaderBar: false, showTabBar: false, externalTelemetry: true, displayBus,
    onOpenDrawer: (spec, api, inst) => blockDrawer.openBlock(spec, api, inst),
  });
  compareBtn = document.createElement('button');
  compareBtn.type = 'button'; compareBtn.className = 'abd-engine-btn'; compareBtn.dataset.el = 'compare-btn';
  compareBtn.setAttribute('aria-pressed', 'false'); compareBtn.textContent = t('navbar.compare');
  compareBtn.addEventListener('click', () => compareCtrl.toggle(compareBtn));
  topLcd?.mountTelemetry({ gateEl: panel?.gatePill?.pillEl, compareBtn });
  const te = panel?.el?.querySelector('[role="tablist"]');
  if (panel?.voiceLedsApi?.el && te) { panel.voiceLedsApi.el.style.marginLeft = 'auto'; te.appendChild(panel.voiceLedsApi.el); }
  topLcd?.sync(); midiLearn.start();
  const fxHost = document.createElement('div'); fxHost.id = 'd50-fx-rack-host';
  shell.keyboardEl?.parentElement?.insertBefore(fxHost, shell.keyboardEl);
  fxRack.mount(fxHost);
  const unsubFx = bridge.onStateChange?.(() => fxRack.sync());
  kbd = mountStandaloneKeyboard(shell.keyboardEl, bridge, { locale, onNoteInput: (n, on) => toolsModals.handleKeyboardNote?.(n, on) });
  const cleanupSubscriptions = bindD50StandaloneSubscriptions({ bridge, hud, topLcd, getPanel: () => panel, blockDrawer, hwDiscovery, onHardwareChange: (ok) => { hardwareReady = Boolean(ok); setNavMenus(); } });
  shell.registerCleanup(() => {
    unsubFx?.(); cleanupDrop(); cleanupSubscriptions(); topLcd?.destroy?.(); notices.destroy(); blockDrawer.destroy(); toolsModals.destroy(); fxRack.destroy(); tools.destroy();
    hwDiscovery.destroy(); patchHistory?.destroy(); midiLearn.destroy(); settings.destroy(); panel?.destroy?.(); kbd?.destroy?.(); hud.destroy(); themeMgr.destroy(); displayBus.destroy();
    if (!options.bridge) bridge.destroy?.();
  });
  document.body?.classList.add('is-ready');
  return { shell, panel, bridge, kbd, topLcd, blockDrawer, settings, midiLearn, destroy: () => shell.destroy() };
}

if (typeof document !== 'undefined' && document.getElementById('app')) void mountStandaloneD50(document.getElementById('app'));
