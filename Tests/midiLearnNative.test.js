// @vitest-environment jsdom
/**
 * @file Tests/midiLearnNative.test.js
 * The native host sends controller input as `onMidiIn`. MIDI Learn must learn
 * and apply from that path, and notes must keep going to the native engine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARAMETERS_SPEC } from '../WebUI/src/contracts/registry.gen.js';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { createD50MidiLearn } from '../WebUI/src/ui/midiLearn.js';

const SPECS = PARAMETERS_SPEC.parameters;
const CUTOFF_INDEX = SPECS.findIndex((p) => p.id === 'u_p1_tvfCutoff');
let learn = null;
let bridge = null;

function makeNativeHost() {
  const listeners = new Map();
  const calls = [];
  window.__ABD_BRIDGE__ = {
    isNative: true,
    on: vi.fn((name, fn) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name)?.delete(fn);
    }),
    call: vi.fn(async (method, args) => {
      calls.push([method, args]);
      return JSON.stringify({ ok: true });
    }),
    getAudioMidiDevices: vi.fn(async () => ({ inputs: [], outputs: [] })),
    setAudioMidiSettings: vi.fn(async () => ({ ok: true })),
  };
  const emit = (event, payload) => {
    for (const fn of listeners.get(event) ?? []) fn(payload);
  };
  const methods = (name) => calls.filter(([method]) => method === name);
  return { emit, calls, methods };
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  learn?.destroy();
  learn = null;
  bridge?.destroy();
  bridge = null;
  delete window.__ABD_BRIDGE__;
});

describe('ABDRD50 MIDI Learn native input', () => {
  it('learns and applies controls from native onMidiIn without forwarding MIDI back', () => {
    const host = makeNativeHost();
    bridge = createD50Bridge({ autoStart: false });
    expect(bridge.isNative).toBe(true);
    learn = createD50MidiLearn(bridge, { learnTimeoutMs: 0, getLocale: () => 'es' });
    learn.start();

    learn.store.startLearning(CUTOFF_INDEX, 'u_p1_tvfCutoff', 'replace');
    host.emit('onMidiIn', { data: [0xb0, 74, 64] });
    expect(learn.store.getState().isLearning).toBe(false);
    expect(learn.store.getState().mappings).toHaveLength(1);
    expect(learn.getProfile()).toBe('Generic');

    host.emit('onMidiIn', { data: [0xb0, 74, 127] });
    const applied = host.methods('setParamByKey').at(-1);
    expect(applied?.[1]).toMatchObject({ key: 'u.p1.tvfCutoff', value: 100 });
    expect(host.methods('handleRawMidi')).toHaveLength(0);

    // Unmapped controls stay with the native engine and are not re-sent.
    host.emit('onMidiIn', { data: [0xb0, 20, 64] });
    expect(host.methods('handleRawMidi')).toHaveLength(0);

    // Notes still reach the native engine through the bridge.
    bridge.noteOn(60, 0.8);
    bridge.noteOff(60);
    expect(host.methods('noteOn').at(-1)?.[1]).toMatchObject({ note: 60, velocity: 0.8 });
    expect(host.methods('noteOff').at(-1)?.[1]).toMatchObject({ note: 60 });

    // A stray note on the controller channel is ignored by MIDI Learn.
    host.emit('onMidiIn', { data: [0x90, 64, 100] });
    expect(host.methods('handleRawMidi')).toHaveLength(0);
    expect(learn.store.getState().mappings).toHaveLength(1);
  });

  it('does not apply native controls after MIDI Learn is destroyed', () => {
    const host = makeNativeHost();
    bridge = createD50Bridge({ autoStart: false });
    learn = createD50MidiLearn(bridge, { learnTimeoutMs: 0 });
    learn.start();
    learn.store.upsertMapping({
      sourceType: 0, number: 74, targetIndex: CUTOFF_INDEX, targetKey: 'u_p1_tvfCutoff',
    });
    learn.destroy();
    learn = null;

    host.emit('onMidiIn', { data: [0xb0, 74, 127] });
    expect(host.methods('setParamByKey')).toHaveLength(0);
  });
});
