import { WebMidiDiscovery } from '@abdsynths/shared/utils/Midi/webMidiDiscovery.js';
import rolandD50Contract from '@abdsynths/shared/contracts/roland_d50.json';
import { buildD50Rq1Frame } from './d50HardwareMidiOut.js';

export function createD50HardwareDiscovery(bridge) {
  let status = { connected: false, scanning: false, displayName: 'D-50', portName: '', deviceId: 0x00, outPortIndex: 0 };
  const listeners = new Set();
  const discovery = new WebMidiDiscovery({
    contracts: [rolandD50Contract],
    preferredIds: ['roland_d50'],
    onTrace: (dir, _port, hex) => bridge?.recordSysEx?.(dir.toUpperCase(), hex),
  });

  const emit = () => {
    const snap = { ...status };
    listeners.forEach((cb) => cb(snap));
  };

  async function scan(timeoutMs = 360) {
    status = { ...status, scanning: true };
    emit();
    try {
      const results = await discovery.scan(timeoutMs);
      const found = results.find((r) => r.hardwareId === 'roland_d50') || results[0] || null;
      if (found) {
        const outIdx = Number(found.outPortIndex);
        status = {
          connected: true,
          scanning: false,
          displayName: found.displayName || 'Roland D-50',
          portName: found.portName || '',
          deviceId: Number.isFinite(Number(found.deviceId)) ? Number(found.deviceId) : 0x00,
          outPortIndex: found.outPortIndex == null || found.outPortIndex === '' || !Number.isFinite(outIdx) ? 1 : outIdx,
        };
        bridge?.setHardwareDeviceId?.(status.deviceId);
        if (status.outPortIndex > 0) {
          bridge?.setMidiOutPort?.({ send: (bytes) => discovery.sendRaw(status.outPortIndex, bytes) });
        }
      } else {
        status = { ...status, connected: false, scanning: false, portName: '', outPortIndex: 0 };
      }
    } catch {
      status = { ...status, connected: false, scanning: false };
    }
    emit();
    return status;
  }

  function requestPatchDump() {
    const rq = buildD50Rq1Frame([0x00, 0x00, 0x00], [0x00, 0x03, 0x40], status.deviceId || 0x00);
    if (status.outPortIndex > 0) discovery.sendRaw(status.outPortIndex, rq);
    bridge?.sendHardwareSysEx?.(rq);
    return rq;
  }

  return {
    scan,
    requestPatchDump,
    getStatus: () => ({ ...status }),
    onStatus: (cb) => {
      if (typeof cb !== 'function') return () => {};
      listeners.add(cb);
      cb({ ...status });
      return () => listeners.delete(cb);
    },
    destroy: () => {
      listeners.clear();
      discovery.destroy?.();
    },
  };
}
