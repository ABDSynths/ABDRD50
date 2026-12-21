// @vitest-environment jsdom
/**
 * @file Tests/midiLearn.test.js
 * MIDI Learn: one click learns a CC, the learned CC drives its D-50 parameter,
 * the map is saved per controller profile, and the drawer switches profiles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PARAMETERS_SPEC } from '../WebUI/src/contracts/registry.gen.js';
import { createD50SettingsController } from '../WebUI/src/ui/settingsWiring.js';
import {
  annotateParamIndexes,
  createD50MidiLearn,
  getParamSpec,
  midiLearnStorageKey,
  midiMessageToLearnInput,
  paramValueFromNorm,
} from '../WebUI/src/ui/midiLearn.js';

const SPECS = PARAMETERS_SPEC.parameters;
const CUTOFF_INDEX = SPECS.findIndex((p) => p.id === 'u_p1_tvfCutoff');
const RESONANCE_INDEX = SPECS.findIndex((p) => p.id === 'u_p1_tvfResonance');
const originalRequestMIDIAccess = navigator.requestMIDIAccess;
let learn = null;
let settings = null;

function fakeBridge() {
  const params = {};
  return {
    isNative: false,
    params,
    getParam: (k) => params[k],
    setParam: vi.fn((k, v) => { params[k] = v; }),
    sendRawMidi: vi.fn(),
    setMidiOutPort: vi.fn(),
  };
}

function mockMidiInput(name) {
  const input = { id: 'in1', name };
  const output = { id: 'out1', name: 'D-50 OUT', send: vi.fn() };
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    writable: true,
    value: vi.fn(async () => ({
      inputs: new Map([['in1', input]]),
      outputs: new Map([['out1', output]]),
    })),
  });
  return input;
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  learn?.destroy();
  learn = null;
  settings?.destroy();
  settings = null;
  if (originalRequestMIDIAccess === undefined) delete navigator.requestMIDIAccess;
  else Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    writable: true,
    value: originalRequestMIDIAccess,
  });
});

describe('ABDRD50 MIDI Learn', () => {
  it('learns a CC with one message and saves the map under the controller profile', () => {
    const bridge = fakeBridge();
    learn = createD50MidiLearn(bridge, { learnTimeoutMs: 0, getLocale: () => 'es' });
    learn.store.startLearning(CUTOFF_INDEX, 'u_p1_tvfCutoff', 'replace');
    expect(learn.store.getState().isLearning).toBe(true);

    expect(learn.handleMidiBytes([0xb0, 74, 64], 'Arturia KeyLab')).toBe(true);
    const state = learn.store.getState();
    expect(state.isLearning).toBe(false);
    expect(state.mappings).toHaveLength(1);
    expect(state.mappings[0]).toMatchObject({ number: 74, targetIndex: CUTOFF_INDEX, targetKey: 'u_p1_tvfCutoff' });
    expect(learn.getProfile()).toBe('Arturia KeyLab');
    const key = midiLearnStorageKey('Arturia KeyLab');
    expect(key).toBe('abdrd50.midiLearn.arturia-keylab');
    expect(JSON.parse(localStorage.getItem(key))[0].number).toBe(74);
  });

  it('learns and drives parameters from Web MIDI input, consuming mapped CCs', async () => {
    const bridge = fakeBridge();
    const input = mockMidiInput('Arturia KeyLab');
    learn = createD50MidiLearn(bridge, { learnTimeoutMs: 0 });
    settings = createD50SettingsController(bridge, {
      onMidiIn: (data, port) => learn.handleMidiBytes(data, port?.name) === true,
    });
    await settings.refreshMidi();
    expect(typeof input.onmidimessage).toBe('function');

    learn.store.startLearning(CUTOFF_INDEX, 'u_p1_tvfCutoff', 'replace');
    input.onmidimessage({ data: new Uint8Array([0xb0, 74, 64]) });
    expect(learn.store.getState().mappings).toHaveLength(1);
    expect(bridge.sendRawMidi).not.toHaveBeenCalled();

    input.onmidimessage({ data: new Uint8Array([0xb0, 74, 127]) });
    expect(bridge.setParam).toHaveBeenCalledWith('u.p1.tvfCutoff', 100);
    expect(bridge.sendRawMidi).not.toHaveBeenCalled();

    input.onmidimessage({ data: new Uint8Array([0xb0, 20, 64]) });
    expect(bridge.sendRawMidi).toHaveBeenCalledTimes(1);
    expect(Array.from(bridge.sendRawMidi.mock.calls[0][0])).toEqual([0xb0, 20, 64]);

    input.onmidimessage({ data: new Uint8Array([0x90, 60, 100]) });
    expect(bridge.sendRawMidi).toHaveBeenCalledTimes(2);
  });

  it('keeps a separate map for each controller profile and restores it when switching back', () => {
    const bridge = fakeBridge();
    learn = createD50MidiLearn(bridge, { learnTimeoutMs: 0, profile: 'Arturia KeyLab', autoProfile: false });
    learn.store.startLearning(CUTOFF_INDEX, 'u_p1_tvfCutoff', 'replace');
    learn.handleMidiBytes([0xb0, 74, 10]);
    expect(learn.getStorageKey()).toBe(midiLearnStorageKey('Arturia KeyLab'));

    learn.setProfile('Novation Launchkey');
    expect(learn.store.getState().mappings).toHaveLength(0);
    learn.store.startLearning(RESONANCE_INDEX, 'u_p1_tvfResonance', 'replace');
    learn.handleMidiBytes([0xb0, 71, 10]);

    expect(JSON.parse(localStorage.getItem(midiLearnStorageKey('Arturia KeyLab')))[0].number).toBe(74);
    expect(JSON.parse(localStorage.getItem(midiLearnStorageKey('Novation Launchkey')))[0].number).toBe(71);

    learn.setProfile('Arturia KeyLab');
    expect(learn.store.getState().mappings).toHaveLength(1);
    expect(learn.store.getState().mappings[0]).toMatchObject({ number: 74, targetIndex: CUTOFF_INDEX });
    learn.handleMidiBytes([0xb0, 74, 127]);
    expect(bridge.setParam).toHaveBeenCalledWith('u.p1.tvfCutoff', 100);
  });

  it('shows the map in the drawer and switches controller profiles from the profile bar', () => {
    const bridge = fakeBridge();
    learn = createD50MidiLearn(bridge, {
      learnTimeoutMs: 0, profile: 'Arturia KeyLab', autoProfile: false, getLocale: () => 'es',
    });
    learn.start();
    learn.store.upsertMapping({
      sourceType: 0, number: 74, targetIndex: CUTOFF_INDEX, targetKey: 'u_p1_tvfCutoff',
    });

    learn.openDrawer();
    const overlay = document.querySelector('.abd-midi-drawer-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelectorAll('.abd-midi-row')).toHaveLength(1);
    expect(overlay.textContent).toContain('CC 74');
    expect(overlay.textContent).toContain('Upper P1 TVF Cutoff');

    const input = overlay.querySelector('[data-ml-profile-input]');
    expect(input.value).toBe('Arturia KeyLab');
    input.value = 'Novation Launchkey';
    overlay.querySelector('[data-ml-profile-apply]').click();
    expect(overlay.querySelectorAll('.abd-midi-row')).toHaveLength(0);
    expect(learn.getProfile()).toBe('Novation Launchkey');

    input.value = 'Arturia KeyLab';
    overlay.querySelector('[data-ml-profile-apply]').click();
    expect(overlay.querySelectorAll('.abd-midi-row')).toHaveLength(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.style.display).toBe('none');
  });

  it('maps D-50 controls to parameter indexes and reads CC, AT and pitch bend', () => {
    const spec = getParamSpec('u_p1_tvfCutoff');
    expect(paramValueFromNorm(spec, 100 / 127)).toBe(79);
    expect(paramValueFromNorm(spec, 1)).toBe(100);

    document.body.innerHTML = '<div data-param-id="u.p1.tvfCutoff"></div><div data-param-id="totalVolume"></div>';
    expect(annotateParamIndexes(document)).toBe(2);
    expect(document.querySelector('[data-param-id="u.p1.tvfCutoff"]').getAttribute('data-param-index')).toBe(String(CUTOFF_INDEX));
    expect(document.querySelector('[data-param-id="totalVolume"]').getAttribute('data-param-index')).toBe('12');

    expect(midiMessageToLearnInput([0xb3, 74, 12])).toMatchObject({ sourceType: 0, channel: 4, number: 74, rawValue: 12 });
    expect(midiMessageToLearnInput([0xd0, 90])).toMatchObject({ sourceType: 2, number: 0, rawValue: 90 });
    expect(midiMessageToLearnInput([0xe1, 0x00, 0x40]).sourceType).toBe(3);
    expect(midiMessageToLearnInput([0xb0, 6, 10])).toBeNull();
    expect(midiMessageToLearnInput([0x90, 60, 100])).toBeNull();
  });
});
