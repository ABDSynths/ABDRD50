import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';

const flush = async () => { for (let i = 0; i < 10; ++i) await Promise.resolve(); };

describe('ABDRD50 native polling', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete window.__ABD_BRIDGE__;
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('does not overlap telemetry polls, pauses when hidden, handles preset null, and stops', async () => {
    vi.useFakeTimers();
    window.__ABD_BRIDGE__ = { isNative: true };
    const telemetry = [];
    let resolveTel = null;
    const rpc = vi.fn((method) => {
      if (method === 'getFactoryPresets') {
        return Promise.resolve(JSON.stringify({ presets: [{ index: 0, name: 'Fantasia' }] }));
      }
      if (method === 'getStateJson') {
        return Promise.resolve(JSON.stringify({ preset: null, presetName: 'Fantasia', params: { 'u.lowEqGain': 5 } }));
      }
      if (method === 'getTelemetryJson') {
        telemetry.push(1);
        return new Promise((resolve) => { resolveTel = resolve; });
      }
      return Promise.resolve(JSON.stringify({ ok: true }));
    });
    const bridge = createD50Bridge({ autoStart: false, customRpc: rpc });
    expect(bridge.isNative).toBe(true);
    bridge.applyStateJson(JSON.stringify({ preset: 2, params: {} }));
    expect(bridge.getPresetIndex()).toBe(2);
    const telCb = vi.fn();
    bridge.onTelemetry(telCb);

    bridge.startNativeSync();
    bridge.startNativeSync();
    await flush();
    expect(bridge.getPresetIndex()).toBe(2);
    expect(rpc.mock.calls.filter(([m]) => m === 'getTelemetryJson').length).toBe(0);

    await vi.advanceTimersByTimeAsync(60);
    expect(telemetry.length).toBe(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(telemetry.length).toBe(1);
    resolveTel(JSON.stringify({ activeVoices: 3 }));
    await flush();
    expect(telCb).toHaveBeenCalledTimes(1);
    expect(telCb.mock.calls[0][0].activeVoices).toBe(3);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await vi.advanceTimersByTimeAsync(600);
    expect(telemetry.length).toBe(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await vi.advanceTimersByTimeAsync(250);
    expect(telemetry.length).toBe(2);
    resolveTel(JSON.stringify({ activeVoices: 1 }));
    await flush();
    expect(telCb).toHaveBeenCalledTimes(2);

    bridge.stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(telemetry.length).toBe(2);
    bridge.destroy();
  });
});
