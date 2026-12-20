import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';

describe('d50Bridge native __ABD_BRIDGE__ RPCs', () => {
  afterEach(() => {
    delete globalThis.window;
  });

  it('routes noteOn, noteOff, setParam, bootstrapWorkspace, mountBankFromFile, and audio status cleanly', async () => {
    const calls = [];
    const getAudioMidiDevices = vi.fn(async () => ({ inputs: ['D-50'], outputs: ['Default'] }));
    const setAudioMidiSettings = vi.fn(async () => ({ ok: true }));
    globalThis.window = {
      __ABD_BRIDGE__: {
        isNative: true,
        call: vi.fn(async (method, args) => {
          calls.push([method, args]);
          if (method === 'getFactoryPresets') return JSON.stringify({ presets: [{ index: 0, name: 'Fantasia' }] });
          if (method === 'getStateJson') return JSON.stringify({ preset: 0, presetName: 'Fantasia', params: {} });
          return JSON.stringify({ ok: true });
        }),
        getAudioMidiDevices,
        setAudioMidiSettings,
      },
    };

    const bridge = createD50Bridge({ autoStart: false });
    expect(bridge.isNative).toBe(true);

    const audioStatuses = [];
    bridge.onAudioStatus((st, detail) => audioStatuses.push([st, detail]));
    expect(audioStatuses).toEqual([['ready', 'Native']]);

    bridge.noteOn(60, 0.9);
    bridge.noteOff(60);
    bridge.setParam('u.p1.tvfCutoff', 77);
    await bridge.rpc('bootstrapWorkspace', {});
    await bridge.rpc('mountBankFromFile', { filePath: 'C:/Banks/Roland_D50.abdbank' });
    await bridge.getAudioMidiDevices();
    await bridge.setAudioMidiSettings({ sampleRate: 48000 });

    const methods = calls.map(([m]) => m);
    expect(methods).toContain('noteOn');
    expect(methods).toContain('noteOff');
    expect(methods).toContain('setParamByKey');
    expect(methods).toContain('bootstrapWorkspace');
    expect(methods).toContain('mountBankFromFile');
    expect(getAudioMidiDevices).toHaveBeenCalledTimes(1);
    expect(setAudioMidiSettings).toHaveBeenCalledTimes(1);

    // Verify loadFactoryPreset unpacks 448-byte syxHex into flat params
    const raw = new Uint8Array(448);
    raw[13] = 88; // u.p1.tvfCutoff
    raw[0] = 42;  // u.p1.coarse
    const syxHex = Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('');
    globalThis.window.__ABD_BRIDGE__.call = vi.fn(async (method) => (
      method === 'loadFactoryPreset' ? JSON.stringify({ preset: 1, presetName: 'Metal Harp', syxHex }) : JSON.stringify({ ok: true })
    ));
    let seen = null;
    bridge.onStateChange((snap) => { seen = snap; });
    await bridge.loadFactoryPreset(1);
    expect(seen?.presetName).toBe('Metal Harp');
    expect(seen?.['u.p1.tvfCutoff']).toBe(88);
    expect(seen?.['u.p1.coarse']).toBe(42);

    // Verify setChordConfig expands chord intervals on noteOn and noteOff
    const chordCalls = [];
    globalThis.window.__ABD_BRIDGE__.call = vi.fn(async (method, args) => {
      chordCalls.push([method, args]);
      return JSON.stringify({ ok: true });
    });
    bridge.setChordConfig({ enabled: true, intervals: [0, 4, 7] });
    bridge.noteOn(60, 0.8);
    bridge.noteOff(60);
    expect(chordCalls.filter(([m]) => m === 'noteOn').map(([, a]) => a.note)).toEqual([60, 64, 67]);
    expect(chordCalls.filter(([m]) => m === 'noteOff').map(([, a]) => a.note)).toEqual([60, 64, 67]);
    bridge.destroy();
  });
});
