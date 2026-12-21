import { describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ panel: null }));

vi.mock('@abdsynths/shared/components', () => ({
  FxRackChassisPanel: class {
    constructor(_host, options) {
      this.options = options;
      this.slots = [];
      captured.panel = this;
    }
    setSlots(slots) { this.slots = slots; }
    toggle() {}
    setLocale() {}
    destroy() {}
  },
  FxFaceplateModal: class {
    open() {}
    setLocale() {}
    destroy() {}
  },
  MultiBusFxRackModal: class {
    toggle() {}
    setLocale() {}
    destroy() {}
  },
}));

import { createD50FxRackController } from '../WebUI/src/ui/d50FxRack.js';

describe('ABDRD50 FX Rack EQ bypass', () => {
  it('saves and restores EQ gains with gestures and clears bypass on preset change', () => {
    const params = { 'u.lowEqGain': 5, 'u.highEqGain': -7, 'u.chorusRate': 40, 'u.chorusDepth': 50, 'u.chorusBalance': 35, reverbBalance: 35, reverbType: 0, outputMode: 0, modelProfile: 0 };
    let presetIndex = 0;
    let presetName = 'Fantasia';
    const bridge = {
      getParam: (key) => params[key],
      setParam: (key, value) => { params[key] = value; },
      beginGesture: vi.fn(),
      endGesture: vi.fn(),
      getPresetIndex: () => presetIndex,
      getPresetName: () => presetName,
    };
    const fx = createD50FxRackController(bridge, () => 'es');
    fx.mount(document.createElement('div'));
    const onToggle = captured.panel.options.onToggleBypass;
    expect(captured.panel.options.getSlots()[0].p2).toBeCloseTo((-7 + 12) / 24, 6);

    onToggle(0, true);
    expect(params['u.lowEqGain']).toBe(0);
    expect(params['u.highEqGain']).toBe(0);
    expect(captured.panel.options.getSlots()[0].bypass).toBe(true);
    expect(bridge.beginGesture).toHaveBeenCalledWith('fx-bay-0');
    expect(bridge.endGesture).toHaveBeenCalledWith('fx-bay-0');

    onToggle(0, false);
    expect(params['u.lowEqGain']).toBe(5);
    expect(params['u.highEqGain']).toBe(-7);
    expect(captured.panel.options.getSlots()[0].bypass).toBe(false);

    onToggle(0, true);
    expect(params['u.lowEqGain']).toBe(0);
    presetIndex = 1;
    presetName = 'Metal Harp';
    fx.sync();
    expect(captured.panel.options.getSlots()[0].bypass).toBe(false);
    expect(bridge.beginGesture.mock.calls.filter(([key]) => key === 'fx-bay-0').length).toBe(3);
    fx.destroy();
  });
});
