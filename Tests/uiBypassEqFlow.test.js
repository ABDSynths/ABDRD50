import { afterEach, describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ panel: null }));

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
});
