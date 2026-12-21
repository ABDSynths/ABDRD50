import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50SettingsController } from '../WebUI/src/ui/settingsWiring.js';

const originalRequestMIDIAccess = navigator.requestMIDIAccess;

afterEach(() => {
  localStorage.removeItem('abdsynths.midiOutPort');
  if (originalRequestMIDIAccess === undefined) delete navigator.requestMIDIAccess;
  else Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true, writable: true, value: originalRequestMIDIAccess,
  });
});

function makeMidiAccess() {
  const input = { id: 'in1', name: 'D-50 IN' };
  const output = { id: 'out1', name: 'D-50 OUT', send: vi.fn() };
  return {
    input,
    output,
    access: {
      inputs: new Map([['in1', input]]),
      outputs: new Map([['out1', output]]),
    },
  };
}

function mockMidiAccess(access) {
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true, writable: true, value: vi.fn(async () => access),
  });
}

describe('ABDRD50 Web MIDI forwarding', () => {
  it('forwards all MIDI message types, keeps disabled inputs disabled, and preserves hardware output', async () => {
    const { input, access } = makeMidiAccess();
    mockMidiAccess(access);
    const bridge = {
      isNative: false,
      sendRawMidi: vi.fn(),
      setMidiOutPort: vi.fn(),
    };
    const settings = createD50SettingsController(bridge, { hasHardwareOut: () => true });
    await settings.refreshMidi();
    expect(navigator.requestMIDIAccess).toHaveBeenCalledWith({ sysex: true });
    expect(typeof input.onmidimessage).toBe('function');

    const messages = [
      [0x90, 60, 100], [0x80, 60, 0], [0xb0, 1, 64], [0xb0, 64, 127],
      [0xe0, 0, 64], [0xd0, 80], [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7],
    ];
    for (const message of messages) input.onmidimessage({ data: new Uint8Array(message) });
    expect(bridge.sendRawMidi).toHaveBeenCalledTimes(messages.length);
    messages.forEach((message, i) => {
      expect(Array.from(bridge.sendRawMidi.mock.calls[i][0])).toEqual(message);
    });
    expect(bridge.setMidiOutPort).not.toHaveBeenCalled();

    settings.toggleMidiInput('D-50 IN');
    bridge.sendRawMidi.mockClear();
    await settings.refreshMidi();
    input.onmidimessage({ data: new Uint8Array([0x90, 64, 90]) });
    expect(bridge.sendRawMidi).not.toHaveBeenCalled();
    settings.destroy();
  });

  it('uses the Web MIDI output when no hardware output is routed', async () => {
    const { output, access } = makeMidiAccess();
    mockMidiAccess(access);
    const bridge = { isNative: false, sendRawMidi: vi.fn(), setMidiOutPort: vi.fn() };
    const settings = createD50SettingsController(bridge, { hasHardwareOut: () => false });
    await settings.refreshMidi();
    expect(bridge.setMidiOutPort).toHaveBeenCalledWith(output);
    settings.destroy();
  });

  it('keeps the user-selected MIDI output after refreshing Web MIDI', async () => {
    localStorage.setItem('abdsynths.midiOutPort', 'Synth B OUT');
    const outA = { id: 'outA', name: 'Synth A OUT', send: vi.fn() };
    const outB = { id: 'outB', name: 'Synth B OUT', send: vi.fn() };
    mockMidiAccess({
      inputs: new Map(),
      outputs: new Map([['outA', outA], ['outB', outB]]),
    });
    const bridge = { isNative: false, sendRawMidi: vi.fn(), setMidiOutPort: vi.fn() };
    const settings = createD50SettingsController(bridge, { hasHardwareOut: () => false });
    await settings.refreshMidi();
    expect(bridge.setMidiOutPort).toHaveBeenCalledWith(outB);
    bridge.setMidiOutPort.mockClear();
    await settings.refreshMidi();
    expect(bridge.setMidiOutPort).toHaveBeenCalledWith(outB);
    expect(bridge.setMidiOutPort).not.toHaveBeenCalledWith(outA);
    settings.destroy();
  });
});
