import { describe, expect, it, vi } from 'vitest';
import { importD50SlotSyx } from '../WebUI/src/ui/bankSetup.js';
import { createD50HardwareDiscovery } from '../WebUI/src/bridge/d50HardwareDiscovery.js';

const mockState = vi.hoisted(() => ({ results: [], sent: [] }));

vi.mock('@abdsynths/shared/utils/Midi/webMidiDiscovery.js', () => ({
  WebMidiDiscovery: class {
    async scan() { return mockState.results; }
    sendRaw(index, bytes) { mockState.sent.push([index, Array.from(bytes)]); return true; }
    destroy() {}
  },
}));

describe('ABDRD50 bank slots and MIDI port index', () => {
  it('loads a bank .syx slot through importSyxBuffer as DT1 chunks', async () => {
    const raw = new Uint8Array(448);
    raw[13] = 0x55;
    raw[384] = 0x41;
    const syxHex = Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('');
    const importSyxBuffer = vi.fn(async (bytes) => [{ bytes }]);
    const bridge = { importSyxBuffer };

    expect(await importD50SlotSyx(bridge, syxHex)).toBe(true);
    expect(importSyxBuffer).toHaveBeenCalledTimes(1);
    const dt1 = importSyxBuffer.mock.calls[0][0];
    expect(dt1).toBeInstanceOf(Uint8Array);
    expect(dt1.length).toBe(468);
    expect(Array.from(dt1.slice(0, 8))).toEqual([0xf0, 0x41, 0x00, 0x14, 0x12, 0x00, 0x00, 0x00]);
    expect(dt1[8 + 13]).toBe(0x55);
    expect(Array.from(dt1.slice(271, 274))).toEqual([0x00, 0x02, 0x00]);

    const emptyBridge = { importSyxBuffer: vi.fn(async () => []) };
    expect(await importD50SlotSyx(emptyBridge, syxHex)).toBe(false);
  });

  it('keeps a valid outPortIndex of 0 and does not invent port 1', async () => {
    mockState.results = [{
      hardwareId: 'roland_d50', displayName: 'Roland D-50', portName: 'D-50',
      outPortIndex: 0, deviceId: 0x17,
    }];
    mockState.sent = [];
    const bridge = {
      setHardwareDeviceId: vi.fn(),
      setMidiOutPort: vi.fn(),
      sendHardwareSysEx: vi.fn(),
    };
    const discovery = createD50HardwareDiscovery(bridge);
    const status = await discovery.scan(10);
    expect(status.connected).toBe(true);
    expect(status.outPortIndex).toBe(0);
    expect(bridge.setHardwareDeviceId).toHaveBeenCalledWith(0x17);
    expect(bridge.setMidiOutPort).not.toHaveBeenCalled();
    const rq = discovery.requestPatchDump();
    expect(bridge.sendHardwareSysEx).toHaveBeenCalledWith(rq);
    expect(mockState.sent).toEqual([]);
  });

  it('routes hardware SysEx through a nonzero outPortIndex', async () => {
    mockState.results = [{
      hardwareId: 'roland_d50', displayName: 'Roland D-50', portName: 'D-50',
      outPortIndex: 2, deviceId: 0x17,
    }];
    mockState.sent = [];
    const ports = [];
    const bridge = {
      setHardwareDeviceId: vi.fn(),
      setMidiOutPort: (port) => ports.push(port),
      sendHardwareSysEx: vi.fn(),
    };
    const discovery = createD50HardwareDiscovery(bridge);
    const status = await discovery.scan(10);
    expect(status.outPortIndex).toBe(2);
    expect(ports.length).toBe(1);
    ports[0].send([0xf0, 0xf7]);
    expect(mockState.sent[0]).toEqual([2, [0xf0, 0xf7]]);
    discovery.requestPatchDump();
    expect(mockState.sent[1][0]).toBe(2);
  });
});
