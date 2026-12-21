import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseD50SyxBuffer } from '@abdsynths/shared/components/synth-engines';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { createD50MenuActionHandler } from '../WebUI/src/ui/menuActions.js';
import { initI18n } from '../WebUI/src/i18n/index.js';

const D50_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz1234567890-';

function nameBytes(label) {
  const out = new Uint8Array(18);
  for (let i = 0; i < Math.min(18, label.length); ++i) out[i] = Math.max(0, D50_CHARS.indexOf(label[i]));
  return out;
}

function buildBank64() {
  const bank = new Uint8Array(64 * 448);
  for (let s = 0; s < 64; ++s) {
    const off = s * 448;
    bank[off + 13] = (s * 3) % 101;
    bank.set(nameBytes(`B${String(s).padStart(2, '0')} PATCH`), off + 384);
  }
  return bank;
}

describe('ABDRD50 complete 64-patch .syx bank', () => {
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;

  afterEach(() => {
    delete window.__ABD_BRIDGE__;
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
  });

  it('imports all 64 patches, loads any slot and exports the full bank', async () => {
    window.__ABD_BRIDGE__ = { isNative: true };
    const calls = [];
    const customRpc = vi.fn(async (method, args) => {
      calls.push([method, args]);
      return JSON.stringify({ ok: true });
    });
    const bridge = createD50Bridge({ autoStart: false, customRpc });
    const bank = buildBank64();
    const patches = await bridge.importSyxBuffer(bank);
    expect(patches.length).toBe(64);
    expect(bridge.listFactoryPresets().length).toBe(64);
    expect(bridge.listFactoryPresets()[0]).toBe('B00 PATCH');
    expect(bridge.listFactoryPresets()[63]).toBe('B63 PATCH');
    expect(bridge.getFactoryPresetMeta()[37].syxHex).toBe(patches[37].syxHex);
    expect(calls.filter(([m]) => m === 'loadSysexHex').pop()[1].syxHex).toBe(patches[0].syxHex);
    expect(bridge.getPresetIndex()).toBe(0);

    await bridge.loadFactoryPreset(37);
    expect(bridge.getPresetIndex()).toBe(37);
    expect(bridge.getPresetName()).toBe('B37 PATCH');
    expect(bridge.getParam('u.p1.tvfCutoff')).toBe((37 * 3) % 101);
    expect(calls.filter(([m]) => m === 'loadSysexHex').pop()[1].syxHex).toBe(patches[37].syxHex);

    const exported = bridge.exportBankSyxBytes();
    expect(exported).toBeInstanceOf(Uint8Array);
    expect(exported.length).toBe(64 * 468);
    expect(Array.from(exported.slice(0, 8))).toEqual([0xf0, 0x41, 0x00, 0x14, 0x12, 0x02, 0x00, 0x00]);
    const round = parseD50SyxBuffer(exported);
    expect(round.length).toBe(64);
    expect(round[0].name).toBe('B00 PATCH');
    expect(round[37].name).toBe('B37 PATCH');
    expect(round[63].syxHex).toBe(patches[63].syxHex);
    expect(round[37].params['u.p1.tvfCutoff']).toBe((37 * 3) % 101);
    bridge.destroy();
  });

  it('downloads the full bank from the export menu action', () => {
    initI18n('es');
    const bankBytes = new Uint8Array(64 * 468);
    const patchBytes = new Uint8Array(468);
    const bridge = {
      getPresetName: () => 'Full Bank Test',
      exportBankSyxBytes: vi.fn(() => bankBytes),
      exportCurrentPatchSyxBytes: vi.fn(() => patchBytes),
    };
    const blobs = [];
    const downloads = [];
    URL.createObjectURL = vi.fn((blob) => { blobs.push(blob); return 'blob:test'; });
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      downloads.push(this.download);
    });
    const handle = createD50MenuActionHandler({
      bridge, getPanel: () => null, getTopLcd: () => null, getCompareBtn: () => null,
    });

    handle('exportBankSyx');
    expect(bridge.exportBankSyxBytes).toHaveBeenCalledTimes(1);
    expect(blobs.length).toBe(1);
    expect(blobs[0].size).toBe(bankBytes.length);
    expect(downloads[0]).toBe('Full_Bank_Test_bank.syx');

    handle('exportSyx');
    expect(bridge.exportCurrentPatchSyxBytes).toHaveBeenCalledTimes(1);
    expect(blobs.length).toBe(2);
    expect(blobs[1].size).toBe(patchBytes.length);
    expect(downloads[1]).toBe('Full_Bank_Test.syx');
    clickSpy.mockRestore();
  });
});
