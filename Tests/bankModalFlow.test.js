import { afterEach, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ modal: null }));
const storage = vi.hoisted(() => ({ config: null, readFile: async () => null }));

vi.mock('@abdsynths/shared/components/BankManager/index.js', () => ({
  UnifiedBankModal: class {
    constructor(options) { this.options = options; captured.modal = this; this.workspace = null; }
    open() { this.opened = true; }
    close() { this.closed = true; }
    setStatus(msg) { this.status = msg; }
    setWorkspaceData(data) { this.workspace = data; }
  },
  createWorkspacePropertiesSaver: () => ({}),
  ensureWorkspaceGate: async () => ({ configured: true }),
  openWorkspaceBackupModal: () => {},
}));

vi.mock('@abdsynths/shared/utils/BanksStorage/index.js', () => ({
  createWorkspaceStorageDriver: () => ({
    getConfig: async () => storage.config,
    pickBanksRootDir: async () => storage.config,
    readFile: (...args) => storage.readFile(...args),
  }),
}));

vi.mock('@abdsynths/bank-manager-workspace', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scanWorkspace: async () => ({ banks: [] }) };
});

import { openD50UnifiedBankModal } from '../WebUI/src/ui/bankSetup.js';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';

describe('ABDRD50 bank modal .syx slot flow', () => {
  afterEach(() => { captured.modal = null; storage.config = null; storage.readFile = async () => null; });

  it('reads .syx presets and imports a slot as 468-byte DT1 SysEx', async () => {
    const raw = new Uint8Array(448);
    raw[13] = 0x55;
    for (let i = 0; i < 10; ++i) raw[384 + i] = 1;
    const b64 = Buffer.from(raw).toString('base64');
    storage.config = { configured: true, banksRootDir: 'D:/ABDBanks', exists: true };
    storage.readFile = vi.fn(async () => b64);
    const importSyxBuffer = vi.fn(async (bytes) => [{ bytes }]);
    const loadFactoryPreset = vi.fn(async () => true);
    const bridge = {
      importSyxBuffer, loadFactoryPreset,
      refreshNativePresets: vi.fn(async () => {}),
      getFactoryPresets: () => [],
    };
    const { modal } = openD50UnifiedBankModal({ bridge, locale: 'es' });
    expect(modal.opened).toBe(true);
    expect(captured.modal.options).toBe(modal.options);

    const bank = { relPath: 'Roland/Demo.syx', name: 'Demo.syx' };
    const presets = await modal.options.getBankPresets(bank);
    expect(storage.readFile).toHaveBeenCalledWith('Roland/Demo.syx', 'base64');
    expect(presets.length).toBe(1);
    expect(presets[0].syxHex.length).toBe(896);

    expect(await modal.options.onLoadSlot(presets[0], 0, bank)).toBe(true);
    expect(importSyxBuffer).toHaveBeenCalledTimes(1);
    const dt1 = importSyxBuffer.mock.calls[0][0];
    expect(dt1).toBeInstanceOf(Uint8Array);
    expect(dt1.length).toBe(468);
    expect(Array.from(dt1.slice(0, 8))).toEqual([0xf0, 0x41, 0x00, 0x14, 0x12, 0x00, 0x00, 0x00]);
    expect(dt1[8 + 13]).toBe(0x55);

    importSyxBuffer.mockClear();
    expect(await modal.options.onLoadBank(bank)).toBe(true);
    expect(importSyxBuffer).toHaveBeenCalledTimes(1);
    expect(importSyxBuffer.mock.calls[0][0].length).toBe(448);

    expect(await modal.options.onLoadSlot(
      { index: 0, programIndex: 2 }, 0, { relPath: 'builtin:d50_factory_pn', isBuiltIn: true },
    )).toBe(true);
    expect(loadFactoryPreset).toHaveBeenCalledWith(2);
    expect(await modal.options.onLoadSlot(null, 0, bank)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('loads a complete 64-patch .syx bank into all 64 slots', async () => {
    const raw = new Uint8Array(64 * 448);
    const chars = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz1234567890-';
    for (let s = 0; s < 64; ++s) {
      const off = s * 448;
      raw[off + 13] = (s * 3) % 101;
      const label = `B${String(s).padStart(2, '0')} PATCH`;
      for (let i = 0; i < label.length; ++i) raw[off + 384 + i] = Math.max(0, chars.indexOf(label[i]));
    }
    storage.config = { configured: true, banksRootDir: 'D:/ABDBanks', exists: true };
    storage.readFile = vi.fn(async () => Buffer.from(raw).toString('base64'));
    const bridge = createD50Bridge({ autoStart: false });
    const { modal } = openD50UnifiedBankModal({ bridge, locale: 'es' });
    expect(await modal.options.onLoadBank({ relPath: 'Roland/Full64.syx', name: 'Full64.syx' })).toBe(true);
    expect(bridge.getFactoryPresets().length).toBe(64);
    expect(bridge.getFactoryPresets()[0].name).toBe('B00 PATCH');
    expect(bridge.getFactoryPresets()[63].name).toBe('B63 PATCH');
    await bridge.loadFactoryPreset(42);
    expect(bridge.getPresetName()).toBe('B42 PATCH');
    expect(bridge.getParam('u.p1.tvfCutoff')).toBe((42 * 3) % 101);
    bridge.destroy();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});
