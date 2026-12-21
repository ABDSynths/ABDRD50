import { isRpcOk } from './rpcResult.js';

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function createBankMountHelper({ wasmBridge, isNative, rpc, refreshPresets }) {
  return async (bytes) => {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    if (!arr.length) return false;
    if (wasmBridge) {
      wasmBridge.post({ type: 'MOUNT_BANK', binary: arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength) });
      return true;
    }
    if (!isNative) return false;
    const res = await rpc('mountBankFromMemory', { dataBase64: bytesToBase64(arr) }).catch(() => null);
    if (!isRpcOk(res)) return false;
    await refreshPresets?.().catch(() => {});
    return true;
  };
}

const D50_PATCH_BYTES = 448;
const D50_BANK_SLOTS = 64;

function dt1Checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; ++i) sum += bytes[i];
  return (128 - (sum % 128)) % 128;
}

function hexToPatchBytes(hex) {
  if (typeof hex !== 'string' || hex.length < D50_PATCH_BYTES * 2) return null;
  const raw = new Uint8Array(D50_PATCH_BYTES);
  for (let i = 0; i < D50_PATCH_BYTES; ++i) {
    const v = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (!Number.isFinite(v)) return null;
    raw[i] = v & 0xff;
  }
  return raw;
}

export function encodeD50BankSyx(patches, deviceId = 0, maxSlots = D50_BANK_SLOTS) {
  const list = Array.isArray(patches) ? patches : [];
  const frames = [];
  for (let slot = 0; slot < list.length && slot < maxSlots; ++slot) {
    const p = list[slot];
    const raw = p?.rawBytes instanceof Uint8Array && p.rawBytes.length >= D50_PATCH_BYTES
      ? p.rawBytes.subarray(0, D50_PATCH_BYTES)
      : hexToPatchBytes(p?.syxHex);
    if (!raw) continue;
    const base = 0x8000 + slot * D50_PATCH_BYTES;
    for (let off = 0; off < D50_PATCH_BYTES; off += 256) {
      const n = Math.min(256, D50_PATCH_BYTES - off);
      const addr = base + off;
      const frame = new Uint8Array(10 + n);
      frame[0] = 0xf0; frame[1] = 0x41; frame[2] = deviceId & 0x0f; frame[3] = 0x14; frame[4] = 0x12;
      frame[5] = (addr >> 14) & 0x7f; frame[6] = (addr >> 7) & 0x7f; frame[7] = addr & 0x7f;
      for (let k = 0; k < n; ++k) frame[8 + k] = raw[off + k] & 0x7f;
      frame[8 + n] = dt1Checksum(frame.subarray(5, 8 + n));
      frame[9 + n] = 0xf7;
      frames.push(frame);
    }
  }
  const out = new Uint8Array(frames.reduce((total, f) => total + f.length, 0));
  let pos = 0;
  for (const f of frames) { out.set(f, pos); pos += f.length; }
  return out;
}

export function createD50MidiRouter({ onMidi, onSysEx }) {
  let routeMode = 'int';
  let midiChannel = 1;
  let midiOutPort = null;
  let hwDeviceId = 0x00;
  const sysexLog = [];

  const pushSysEx = (dir, bytesOrHex) => {
    const hex = typeof bytesOrHex === 'string'
      ? bytesOrHex
      : Array.from(bytesOrHex).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const entry = { ts: new Date().toLocaleTimeString(), dir, hex };
    sysexLog.unshift(entry);
    if (sysexLog.length > 80) sysexLog.length = 80;
    onSysEx(entry, sysexLog);
  };

  const sendExternalMidi = (bytes) => {
    if (routeMode === 'int' || !midiOutPort?.send) return;
    midiOutPort.send(bytes);
    onMidi('tx');
    if (bytes[0] === 0xf0) pushSysEx('TX', bytes);
  };

  const sendHardwareSysEx = (bytes) => {
    const msg = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    pushSysEx('TX', msg);
    if (midiOutPort?.send) midiOutPort.send(msg);
    onMidi('tx');
    return msg;
  };

  return {
    getRouteMode: () => routeMode,
    setRouteMode(mode) { routeMode = ['int', 'ext', 'both'].includes(mode) ? mode : 'int'; },
    setMidiOutPort(port) { midiOutPort = port || null; },
    setHardwareDeviceId(id) { if (Number.isFinite(Number(id))) hwDeviceId = Number(id) & 0x7f; },
    getHardwareDeviceId: () => hwDeviceId,
    setMidiChannel(ch) { midiChannel = Math.max(1, Math.min(16, Number(ch) || 1)); },
    getTargetMidiChannel: () => midiChannel,
    getSysExLog: () => sysexLog.slice(),
    clearSysExLog() { sysexLog.length = 0; onSysEx(null, []); },
    pushSysEx,
    sendExternalMidi,
    sendHardwareSysEx,
  };
}
