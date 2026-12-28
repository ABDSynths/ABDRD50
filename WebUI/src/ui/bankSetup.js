import '@abdsynths/shared/components/BankManager/unifiedBank.css';
import {
  UnifiedBankModal,
  createWorkspacePropertiesSaver,
  ensureWorkspaceGate,
  openWorkspaceBackupModal,
} from '@abdsynths/shared/components/BankManager/index.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import {
  applyWorkspaceBackup,
  createWorkspaceBackup,
  encodeCoverToWebpDataUrl,
  inspectBackupRestorePlan,
  scanWorkspace,
  storeCoverDataUrl,
} from '@abdsynths/bank-manager-workspace';
import { encodeD50HexToDt1Syx } from '@abdsynths/shared/components/synth-engines';
import { t } from '../i18n/index.js';
import { bootstrapAndRefreshWorkspace } from './workspaceFlow.js';
import { D50_CATALOG, D50_SCOPE_MODELS, buildD50BuiltInBanks, d50Registry, loadD50BankPresets, readD50FileBytes } from './d50BankData.js';
import { isRpcOk } from '../bridge/rpcResult.js';

async function importSyxBytes(bridge, bytes) {
  const patches = await Promise.resolve(bridge?.importSyxBuffer?.(bytes)).catch(() => []);
  return Array.isArray(patches) && patches.length > 0;
}

export async function importD50SlotSyx(bridge, syxHex) {
  const dt1 = encodeD50HexToDt1Syx(syxHex);
  return dt1?.length ? importSyxBytes(bridge, dt1) : false;
}

export function openD50UnifiedBankModal({ bridge, locale = 'es', onClose } = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  const folderLabel = locale === 'es' ? 'Carpeta...' : 'Folder...';
  let modal = null;
  let workspaceRoot = '';
  let mountedBankRel = '';
  const setStatus = (msg) => { if (modal?.setStatus) modal.setStatus(msg); else modal?.view?.setStatus?.(msg); };
  const buildBuiltIns = (wsBanks = []) => buildD50BuiltInBanks(bridge?.getFactoryPresetMeta?.() || [], wsBanks);

  const refreshWorkspace = async () => {
    let cfg = await storageDriver.getConfig?.().catch(() => null);
    const valid = cfg?.configured === true && Boolean(cfg?.banksRootDir) && cfg?.exists !== false;
    if (!valid) {
      const gate = await ensureWorkspaceGate({ storageDriver, locale, synthName: 'ABDRD50' });
      if (gate?.configured !== true) return;
      cfg = gate;
      await bootstrapAndRefreshWorkspace(bridge);
    } else {
      await bridge?.refreshNativePresets?.().catch(() => {});
    }
    workspaceRoot = String(cfg?.banksRootDir || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (workspaceRoot) setStatus(`Workspace: ${workspaceRoot}`);
    const result = await scanWorkspace({
      driver: storageDriver,
      registry: d50Registry,
      scopeModels: D50_SCOPE_MODELS,
      modelCatalog: D50_CATALOG,
    }).catch(() => ({ banks: [] }));
    const wsBanks = Array.isArray(result?.banks) ? result.banks : [];
    const builtIns = buildBuiltIns(wsBanks);
    if (modal?.options) modal.options.builtInBanks = builtIns;
    modal?.setWorkspaceData({ banks: wsBanks, builtInBanks: builtIns });
  };

  const resolveBankFilePath = (bank) => {
    if (typeof bank?.filePath === 'string' && bank.filePath) return bank.filePath;
    const rel = String(bank?.relPath || '');
    if (!rel || rel.startsWith('builtin:') || !workspaceRoot) return '';
    return `${workspaceRoot}/${rel.replace(/\\/g, '/').replace(/^\/+/, '')}`;
  };

  const mountWorkspaceBank = async (bank) => {
    const rel = String(bank?.relPath || '');
    if (!bank || bank.isBuiltIn || !rel || rel.startsWith('builtin:') || /\.(syx|bin)$/i.test(rel)) return false;
    if (mountedBankRel === rel) return true;
    const filePath = resolveBankFilePath(bank);
    if (!filePath) return false;
    const res = await bridge?.rpc?.('mountBankFromFile', { filePath }).catch(() => null);
    if (!isRpcOk(res)) return false;
    mountedBankRel = rel;
    await bridge?.refreshNativePresets?.().catch(() => {});
    return true;
  };

  modal = new UnifiedBankModal({
    modelId: 'abdrd50',
    locale,
    badge: 'D-50',
    title: t('modals.bankTitle'),
    size: 'xl',
    mode: 'modal',
    closedby: 'any',
    closeLabel: t('modals.close'),
    scopeModels: D50_SCOPE_MODELS,
    modelCatalog: D50_CATALOG,
    builtInBanks: buildBuiltIns(),
    banks: [],
    renderToolbarExtra: () => `<button type="button" class="abd-ubm-btn" data-act="pick-folder">${folderLabel}</button>`,
    onPickFolder: async () => {
      const picked = await storageDriver.pickBanksRootDir?.().catch(() => null);
      if (picked?.configured !== true || !picked?.banksRootDir || picked?.exists === false) {
        setStatus(locale === 'es' ? 'Selecciona una carpeta válida.' : 'Select a valid folder.');
        return;
      }
      await bootstrapAndRefreshWorkspace(bridge);
      await refreshWorkspace();
    },
    onRefresh: async () => refreshWorkspace(),
    ...createWorkspacePropertiesSaver({
      storageDriver,
      defaultModelId: 'abdrd50',
      encodeCover: encodeCoverToWebpDataUrl,
      storeCoverDataUrl,
      onSaved: refreshWorkspace,
    }),
    getBankPresets: async (bank) => loadD50BankPresets({ bank, meta: bridge?.getFactoryPresetMeta?.() || [], storageDriver }),
    onLoadSlot: async (slot, slotIdx, bank) => {
      if (!slot) return false;
      if (slot?.syxHex) return importD50SlotSyx(bridge, slot.syxHex);
      await mountWorkspaceBank(bank);
      const idx = Number.isFinite(Number(slot?.programIndex)) ? Number(slot.programIndex) : Number(slot?.index ?? slotIdx);
      if (Number.isFinite(idx)) {
        await bridge?.loadFactoryPreset?.(idx);
        return true;
      }
      return false;
    },
    onLoadBank: async (bank) => {
      const rel = String(bank?.relPath || '');
      if (/\.(syx|bin)$/i.test(rel)) {
        const bytes = await readD50FileBytes(storageDriver, rel);
        return bytes?.length ? importSyxBytes(bridge, bytes) : false;
      }
      const ok = await mountWorkspaceBank(bank);
      if (ok) await bridge?.loadFactoryPreset?.(0);
      return ok;
    },
    hardwareActions: [
      { id: 'send-dt1', label: t('modals.sendDt1'), onClick: () => bridge?.sendD50PatchDumpSysEx?.() },
    ],
    onOpenBackup: () => openWorkspaceBackupModal({
      banks: [],
      scopeModels: D50_SCOPE_MODELS,
      models: D50_CATALOG,
      locale,
      onCreateBackup: ({ selectedModels }) => createWorkspaceBackup({ driver: storageDriver, scopeModels: D50_SCOPE_MODELS, selectedModels }),
      onInspectBackupPlan: (backupBytes) => inspectBackupRestorePlan({ driver: storageDriver, backupBytes, scopeModels: D50_SCOPE_MODELS }),
      onApplyBackup: ({ backupBytes, selectedRelPaths, conflictStrategy }) => applyWorkspaceBackup({ driver: storageDriver, backupBytes, selectedRelPaths, conflictStrategy, scopeModels: D50_SCOPE_MODELS }),
      onRestored: async () => { await refreshWorkspace(); },
    }),
    onClose: () => { onClose?.(); },
  });

  modal.open();
  void refreshWorkspace();
  return { modal, close: () => modal.close() };
}
