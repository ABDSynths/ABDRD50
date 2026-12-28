import { openHardwareMidiModal, openWorkspaceBackupModal } from '@abdsynths/shared/components/BankManager/index.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { applyWorkspaceBackup, createWorkspaceBackup, inspectBackupRestorePlan } from '@abdsynths/bank-manager-workspace';
import rolandD50Contract from '@abdsynths/shared/contracts/roland_d50.json';
import { triggerD50SyxDownload } from '@abdsynths/shared/components/synth-engines';
import { DEFAULT_STORAGE_KEY } from '@abdsynths/shared/i18n';
import { D50_CATALOG, D50_SCOPE_MODELS } from './d50BankData.js';
import { randomizeD50Patch } from './d50Randomize.js';
import { t } from '../i18n/index.js';

export function createD50MenuActionHandler(ctx) {
  const {
    bridge, getPanel, getTopLcd, getCompareBtn, compareCtrl,
    getActiveFamily, getPolarity, getLocale, applyThemeFamilyAndPolarity,
    setLocaleAll, hwDiscovery, tools, toolsModals, fxRack, settings,
    patchHistory, openUnifiedBankModal,
  } = ctx;

  function triggerSyxFileImport() {
    const notices = ctx.getNotices?.() ?? ctx.notices;
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.syx,.d50,.bin';
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0];
      if (!file) return;
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const patches = await bridge.importSyxBuffer?.(buf);
        notices?.show?.(t(patches?.length ? 'modals.dropOk' : 'modals.dropErr'), patches?.length ? 'success' : 'warning');
      } catch {
        notices?.show?.(t('modals.dropErr'), 'warning');
      }
    });
    inp.click();
  }

  function downloadSyx(bytes, suffix = '') {
    if (!bytes?.length) return;
    const base = String(bridge?.getPresetName?.() || 'ABDRD50').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'ABDRD50';
    triggerD50SyxDownload(`${base}${suffix}.syx`, bytes);
  }

  return function handleMenuAction(action, value) {
    const panel = getPanel();
    const topLcd = getTopLcd();
    if (action === 'undo') patchHistory?.undo();
    else if (action === 'redo') patchHistory?.redo();
    else if (action === 'initPatch') void bridge.loadFactoryPreset(0);
    else if (action === 'factoryReset') {
      try {
        if (typeof localStorage !== 'undefined') {
          ['abdrd50.themeFamily', 'abdrd50.polarity', DEFAULT_STORAGE_KEY].forEach((k) => localStorage.removeItem(k));
        }
      } catch { /* ignore */ }
      applyThemeFamilyAndPolarity?.('d50', 'dark');
      setLocaleAll?.('es');
      fxRack?.resetBypass?.();
      settings?.reset?.();
      void Promise.resolve(bridge.loadFactoryPreset?.(0)).catch(() => {}).finally(() => patchHistory?.reset?.());
    }
    else if (action === 'panic') bridge.allNotesOff();
    else if (action === 'compare') compareCtrl?.toggle(getCompareBtn?.());
    else if (action === 'randomize') randomizeD50Patch(bridge, panel?.displayBus);
    else if (action === 'midiLearn') ctx.midiLearn?.toggleDrawer?.();
    else if (action === 'toneUpper') { panel?.setActiveTone?.('u'); topLcd?.syncToneButtons?.('u'); fxRack?.setActiveTone?.('u'); }
    else if (action === 'toneLower') { panel?.setActiveTone?.('l'); topLcd?.syncToneButtons?.('l'); fxRack?.setActiveTone?.('l'); }
    else if (action === 'tabFx') fxRack?.toggle?.();
    else if (action === 'tabVector') panel?.switchTab?.('vector');
    else if (action === 'importSyx') triggerSyxFileImport();
    else if (action === 'exportSyx') downloadSyx(bridge.exportCurrentPatchSyxBytes?.());
    else if (action === 'exportBankSyx') downloadSyx(bridge.exportBankSyxBytes?.(), '_bank');
    else if (action === 'scanHardware') {
      void openHardwareMidiModal({ contracts: [rolandD50Contract], locale: getLocale() });
      void hwDiscovery.scan();
    }
    else if (action === 'sendBulkDump') {
      bridge.sendD50PatchDumpSysEx?.();
      void openHardwareMidiModal({ contracts: [rolandD50Contract], locale: getLocale() });
    }
    else if (action === 'fetchBulkDump') {
      hwDiscovery.requestPatchDump?.();
      void openHardwareMidiModal({ contracts: [rolandD50Contract], locale: getLocale() });
    }
    else if (action === 'sendD50Dt1') { bridge.sendD50PatchDumpSysEx?.(); tools.openSysExInspector(); }
    else if (action === 'requestD50Rq1') { hwDiscovery.requestPatchDump?.(); tools.openSysExInspector(); }
    else if (action === 'diagnosticProbe') tools.openDiagnosticProbe();
    else if (action === 'sysexInspector') tools.openSysExInspector();
    else if (action === 'perfDeck') tools.openPerfDeck();
    else if (action === 'audioMidiSettings') void settings.open();
    else if (action === 'togglePolarity') applyThemeFamilyAndPolarity(getActiveFamily(), getPolarity() === 'dark' ? 'light' : 'dark');
    else if (action === 'setThemeFamily' && value) applyThemeFamilyAndPolarity(value, getPolarity());
    else if (action === 'switchLocale' && value) setLocaleAll(value);
    else if (action === 'toggleKeyboard') document.querySelector('#piano-keyboard .kbd-collapse-btn')?.click();
    else if (action === 'openUnifiedBankManager' || action === 'tabPresets') openUnifiedBankModal({ bridge, locale: getLocale() });
    else if (action === 'openWorkspaceBackup') {
      const driver = createWorkspaceStorageDriver({});
      openWorkspaceBackupModal({
        banks: [], scopeModels: D50_SCOPE_MODELS, models: D50_CATALOG, locale: getLocale(),
        onCreateBackup: ({ selectedModels }) => createWorkspaceBackup({ driver, scopeModels: D50_SCOPE_MODELS, selectedModels }),
        onInspectBackupPlan: (backupBytes) => inspectBackupRestorePlan({ driver, backupBytes, scopeModels: D50_SCOPE_MODELS }),
        onApplyBackup: ({ backupBytes, selectedRelPaths, conflictStrategy }) => applyWorkspaceBackup({ driver, backupBytes, selectedRelPaths, conflictStrategy, scopeModels: D50_SCOPE_MODELS }),
      });
    }
    else if (action === 'openArpeggiator') toolsModals.openArpeggiator();
    else if (action === 'openChordMemory') toolsModals.openChordMemory?.();
    else if (action === 'openPianoRoll') toolsModals.openPianoRoll();
    else if (action === 'openMpcPads') toolsModals.openMpcPads();
    else if (action === 'openMidiEffects') toolsModals.openMidiEffects?.('chase');
    else if (action === 'openMidiMonitor') toolsModals.openMidiMonitor?.();
    else if (action === 'openFxTopology') fxRack?.openTopology?.();
  };
}
