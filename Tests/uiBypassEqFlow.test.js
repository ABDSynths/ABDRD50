import { afterEach, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ panel: null }));
const wasm = vi.hoisted(() => ({ posted: [] }));

vi.mock('@abdsynths/shared/utils/wasm/BaseWasmAudioBridge.js', () => ({
  BaseWasmAudioBridge: class {
    onMessage() { return () => {}; }
    post(msg) { wasm.posted.push(msg); }
    initAudio() { return { ok: true }; }
    destroy() {}
  },
}));

vi.mock('@abdsynths/shared/components', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    FxRackChassisPanel: class {
      constructor(_host, options) { this.options = options; captured.panel = this; }
      setSlots(slots) { this.slots = slots; }
      toggle() {}
      setLocale() {}
      destroy() {}
    },
    FxFaceplateModal: class { open() {} setLocale() {} destroy() {} },
    MultiBusFxRackModal: class { toggle() {} setLocale() {} destroy() {} },
  };
});

import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { createD50FxRackController } from '../WebUI/src/ui/d50FxRack.js';

describe('ABDRD50 FX Rack EQ bypass through the native bridge', () => {
  afterEach(() => {
    delete window.__ABD_BRIDGE__;
    captured.panel = null;
    wasm.posted.length = 0;
  });

  it('toggles EQ bypass with balanced gestures, restores gains, and clears bypass on preset change', async () => {
    const beginGesture = vi.fn();
    const endGesture = vi.fn();
    window.__ABD_BRIDGE__ = { isNative: true, beginGesture, endGesture };
    const calls = [];
    const customRpc = vi.fn(async (method, args) => {
      calls.push([method, args]);
      return JSON.stringify({ ok: true });
    });
    const bridge = createD50Bridge({ autoStart: false, customRpc });
    bridge.setParam('u.lowEqGain', 5);
    bridge.setParam('u.highEqGain', -7);
    const fx = createD50FxRackController(bridge, () => 'es');
    fx.mount(document.createElement('div'));

    const slots = captured.panel.options.getSlots();
    expect(slots[0].p1).toBeCloseTo((5 + 12) / 24, 6);
    expect(slots[0].p2).toBeCloseTo((-7 + 12) / 24, 6);

    captured.panel.options.onToggleBypass(0, true);
    expect(bridge.getParam('u.lowEqGain')).toBe(0);
    expect(bridge.getParam('u.highEqGain')).toBe(0);
    expect(captured.panel.options.getSlots()[0].bypass).toBe(true);
    expect(beginGesture).toHaveBeenCalledWith('fx-bay-0');
    expect(endGesture).toHaveBeenCalledWith('fx-bay-0');
    expect(beginGesture).toHaveBeenCalledTimes(1);
    expect(endGesture).toHaveBeenCalledTimes(1);

    captured.panel.options.onToggleBypass(0, false);
    expect(bridge.getParam('u.lowEqGain')).toBe(5);
    expect(bridge.getParam('u.highEqGain')).toBe(-7);
    expect(captured.panel.options.getSlots()[0].bypass).toBe(false);

    captured.panel.options.onToggleBypass(0, true);
    expect(bridge.getParam('u.lowEqGain')).toBe(0);
    await bridge.loadFactoryPreset(1);
    fx.sync();
    expect(captured.panel.options.getSlots()[0].bypass).toBe(false);
    expect(calls.filter(([m]) => m === 'setParamByKey').length).toBeGreaterThanOrEqual(4);
    fx.destroy();
    bridge.destroy();
  });

  it('runs the EQ bypass in WASM and forwards gestures to the worklet without console errors', () => {
    delete window.__ABD_BRIDGE__;
    wasm.posted.length = 0;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bridge = createD50Bridge({ autoStart: false });
    expect(bridge.isNative).toBe(false);
    bridge.setParam('u.lowEqGain', 5);
    bridge.setParam('u.highEqGain', -7);
    const fx = createD50FxRackController(bridge, () => 'es');
    fx.mount(document.createElement('div'));

    expect(() => captured.panel.options.onToggleBypass(0, true)).not.toThrow();
    expect(bridge.getParam('u.lowEqGain')).toBe(0);
    expect(bridge.getParam('u.highEqGain')).toBe(0);
    expect(captured.panel.options.getSlots()[0].bypass).toBe(true);
    expect(() => captured.panel.options.onToggleBypass(0, false)).not.toThrow();
    expect(bridge.getParam('u.lowEqGain')).toBe(5);
    expect(bridge.getParam('u.highEqGain')).toBe(-7);

    expect(wasm.posted.filter((m) => m.type === 'PARAM_GESTURE_BEGIN').map((m) => m.key)).toEqual(['fx-bay-0', 'fx-bay-0']);
    expect(wasm.posted.filter((m) => m.type === 'PARAM_GESTURE_END').map((m) => m.key)).toEqual(['fx-bay-0', 'fx-bay-0']);
    expect(wasm.posted.filter((m) => m.type === 'SET_PARAM_INDEX').length).toBeGreaterThanOrEqual(4);

    bridge.beginGesture('g1');
    bridge.beginGesture('g2');
    expect(() => bridge.endAllGestures()).not.toThrow();
    expect(wasm.posted.filter((m) => m.type === 'PARAM_GESTURE_END').map((m) => m.key).slice(-2)).toEqual(['g1', 'g2']);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    fx.destroy();
    bridge.destroy();
  });

  it('routes bridge begin, end and endAllGestures through the gesture tracker API', () => {
    const beginGesture = vi.fn();
    const endGesture = vi.fn();
    window.__ABD_BRIDGE__ = { isNative: true, beginGesture, endGesture };
    const customRpc = vi.fn(async () => JSON.stringify({ ok: true }));
    const bridge = createD50Bridge({ autoStart: false, customRpc });

    expect(() => bridge.beginGesture('fx-bay-0')).not.toThrow();
    expect(beginGesture).toHaveBeenCalledWith('fx-bay-0');
    expect(() => bridge.endGesture('fx-bay-0')).not.toThrow();
    expect(endGesture).toHaveBeenCalledWith('fx-bay-0');

    expect(() => bridge.beginGesture('fx-bay-0')).not.toThrow();
    expect(() => bridge.beginGesture('fx-bay-1')).not.toThrow();
    expect(() => bridge.endAllGestures()).not.toThrow();
    expect(endGesture).toHaveBeenCalledWith('fx-bay-0');
    expect(endGesture).toHaveBeenCalledWith('fx-bay-1');
    bridge.destroy();
  });
});
