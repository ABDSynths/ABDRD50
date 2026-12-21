import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50PatchHistory } from '../WebUI/src/ui/patchHistory.js';

function createHistoryBridge() {
  const params = { 'u.lowEqGain': 5, 'u.p1.tvfCutoff': 50 };
  let presetIndex = 0;
  let presetName = 'Fantasia';
  const cbs = new Set();
  const pending = [];
  const emit = () => cbs.forEach((cb) => cb({ ...params, presetIndex, presetName, syxHex: 'deadbeef' }));
  return {
    params,
    pending,
    getState: () => ({ ...params, presetName, syxHex: 'deadbeef' }),
    getParam: (k) => params[k],
    setParam: (k, v) => { params[k] = v; emit(); },
    getPresetIndex: () => presetIndex,
    getPresetName: () => presetName,
    setPreset: (idx) => { presetIndex = idx; presetName = `Patch ${idx + 1}`; emit(); },
    loadFactoryPreset: vi.fn((idx) => new Promise((resolve) => {
      pending.push(() => { presetIndex = idx; presetName = `Patch ${idx + 1}`; emit(); resolve(true); });
    })),
    onStateChange: (cb) => { cbs.add(cb); return () => cbs.delete(cb); },
  };
}

const flush = async () => { for (let i = 0; i < 8; ++i) await Promise.resolve(); };
const key = (opts) => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...opts });

describe('ABDRD50 undo/redo UI flow', () => {
  let history = null;
  afterEach(() => { history?.destroy(); history = null; });

  it('serializes async undo/redo so preset loads never overlap', async () => {
    const bridge = createHistoryBridge();
    const onRestored = vi.fn();
    history = createD50PatchHistory(bridge, { onRestored });
    bridge.setParam('u.lowEqGain', 10);
    bridge.setPreset(1);
    bridge.setPreset(2);
    expect(history.getStatus().canUndo).toBe(true);

    const u1 = history.undo();
    await flush();
    expect(bridge.loadFactoryPreset).toHaveBeenCalledTimes(1);
    expect(bridge.loadFactoryPreset).toHaveBeenLastCalledWith(1);
    const u2 = history.undo();
    await flush();
    expect(bridge.loadFactoryPreset).toHaveBeenCalledTimes(1);
    bridge.pending.shift()();
    await flush();
    expect(bridge.loadFactoryPreset).toHaveBeenCalledTimes(2);
    expect(bridge.loadFactoryPreset).toHaveBeenLastCalledWith(0);
    bridge.pending.shift()();
    await Promise.all([u1, u2]);
    expect(bridge.getPresetIndex()).toBe(0);
    expect(bridge.params['u.lowEqGain']).toBe(10);
    expect(onRestored).toHaveBeenCalledTimes(2);

    const r1 = history.redo();
    await flush();
    expect(bridge.loadFactoryPreset).toHaveBeenLastCalledWith(1);
    bridge.pending.shift()();
    await r1;
    expect(bridge.getPresetIndex()).toBe(1);
    expect(bridge.params['u.lowEqGain']).toBe(10);
  });

  it('handles Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, ignores inputs, and resets baseline', async () => {
    const bridge = createHistoryBridge();
    history = createD50PatchHistory(bridge);
    bridge.setParam('u.lowEqGain', 10);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(key({ key: 'z', ctrlKey: true }));
    await flush();
    expect(bridge.params['u.lowEqGain']).toBe(10);
    input.remove();

    const ev = key({ key: 'z', ctrlKey: true });
    document.body.dispatchEvent(ev);
    await flush();
    expect(ev.defaultPrevented).toBe(true);
    expect(bridge.params['u.lowEqGain']).toBe(5);

    document.body.dispatchEvent(key({ key: 'y', ctrlKey: true }));
    await flush();
    expect(bridge.params['u.lowEqGain']).toBe(10);

    document.body.dispatchEvent(key({ key: 'z', ctrlKey: true }));
    await flush();
    document.body.dispatchEvent(key({ key: 'Z', ctrlKey: true, shiftKey: true }));
    await flush();
    expect(bridge.params['u.lowEqGain']).toBe(10);

    bridge.setParam('u.lowEqGain', 33);
    history.reset();
    expect(history.getStatus().canUndo).toBe(false);
    document.body.dispatchEvent(key({ key: 'z', ctrlKey: true }));
    await flush();
    expect(bridge.params['u.lowEqGain']).toBe(33);
  });
});
