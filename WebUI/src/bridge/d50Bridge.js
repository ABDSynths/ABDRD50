import { createWebViewBridgeClient, detectHostKind } from '@abdsynths/shared/utils/WebViewBridgeClient.js';
import { BaseWasmAudioBridge } from '@abdsynths/shared/utils/wasm/BaseWasmAudioBridge.js';
import {
  LA50_PARAM_SPECS,
  encodeD50HexToDt1Syx,
  parseD50SyxBuffer,
  unpackLa50SyxHexToFlatParams,
} from '@abdsynths/shared/components/synth-engines';
import { createGestureTracker } from '@abdsynths/shared/components';
import { encodeD50NameDt1Frame, encodeD50ParamMidiMessages, getD50ParamIndex } from './d50HardwareMidiOut.js';
import { parseD50BankBuffer } from './d50KoaBinCodec.js';
import { createD50BridgeState } from './d50BridgeState.js';
import { createBankMountHelper, createD50MidiRouter, encodeD50BankSyx } from './d50BridgeMidi.js';
import { createNativeMidiInput } from './d50BridgeNativeMidi.js';
import { buildD50PatchFromState } from './d50PatchState.js';

export function createD50Bridge(options = {}) {
  const win = typeof window !== 'undefined' ? window : null;
  const isNative = detectHostKind(win) !== 'wasm';
  const stateCbs = new Set(); const presetsCbs = new Set(); const telCbs = new Set();
  const audioCbs = new Set(); const midiCbs = new Set(); const sysexCbs = new Set();
  const chordCfg = { enabled: false, intervals: [0] }; const activeChordNotes = new Map();

  const wasmBridge = !isNative ? new BaseWasmAudioBridge({
    processorName: 'd50-wasm-processor',
    workletUrls: ['/wasm/d50Worklet.js', './wasm/d50Worklet.js'],
    wasmUrls: ['/wasm/abdrd50_dsp.wasm', './wasm/abdrd50_dsp.wasm'],
  }) : null;
  const client = createWebViewBridgeClient({ wasmBridge });
  const gestures = createGestureTracker({ beginGesture: (k) => client.beginGesture(k), endGesture: (k) => client.endGesture(k) }, { win });
  const nativeMidi = isNative ? createNativeMidiInput(win) : null;
  const rpc = async (method, args = {}) => {
    if (typeof options.customRpc === 'function') return options.customRpc(method, args);
    if (isNative && win?.__ABD_BRIDGE__?.call) return win.__ABD_BRIDGE__.call(method, args);
    return client?.call?.(method, args);
  };

  const st = createD50BridgeState({
    specs: LA50_PARAM_SPECS, rpc, isNative, wasmBridge, autoStart: options.autoStart, onLoadPatchHex: loadPatchHex,
    onState: (snap) => stateCbs.forEach((cb) => cb(snap)),
    onPresets: (list) => presetsCbs.forEach((cb) => cb(list)),
    onTelemetry: (tel) => telCbs.forEach((cb) => cb(tel)),
  });
  const mountBankFromMemory = createBankMountHelper({ wasmBridge, isNative, rpc, refreshPresets: () => st.refreshNativePresets?.() });
  const router = createD50MidiRouter({
    onMidi: (dir) => midiCbs.forEach((cb) => cb(dir)),
    onSysEx: (entry, log) => sysexCbs.forEach((cb) => cb(entry, log)),
  });
  async function loadPatchHex(hex) {
    if (isNative) await rpc('loadSysexHex', { syxHex: hex });
    else if (wasmBridge && hex) { const dt1 = encodeD50HexToDt1Syx(hex, router.getHardwareDeviceId()); if (dt1.length) wasmBridge.post({ type: 'RAW_MIDI', bytes: Array.from(dt1) }); }
  }
  const applyParamLocal = (key, value) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    st.state[key] = num;
    if (wasmBridge) {
      const idx = getD50ParamIndex(key);
      wasmBridge.post(Number.isInteger(idx) ? { type: 'SET_PARAM_INDEX', index: idx, value: num } : { type: 'SET_STATE_JSON', stateJson: JSON.stringify({ params: { [key]: num } }) });
    } else if (isNative) void rpc('setParamByKey', { key, value: num });
    if (router.getRouteMode() !== 'int') encodeD50ParamMidiMessages(key, num, { channel: router.getTargetMidiChannel(), deviceId: router.getHardwareDeviceId(), state: st.state }).forEach((m) => router.sendExternalMidi(m));
    st.emitState();
  };

  const sendRawMidi = (bytes) => {
    const arr = Array.from(bytes || []);
    if (!arr.length) return;
    if (router.getRouteMode() !== 'ext') {
      if (wasmBridge) wasmBridge.post({ type: 'RAW_MIDI', bytes: arr });
      else if (isNative) void rpc('handleRawMidi', { bytes: arr });
    }
    router.sendExternalMidi(new Uint8Array(arr));
  };

  if (wasmBridge) {
    wasmBridge.onMessage?.((msg) => {
      if (msg?.type === 'WASM_READY') {
        audioCbs.forEach((cb) => cb('ready', `${msg.sampleRate || 48000} Hz`));
        wasmBridge.post({ type: 'GET_STATE_JSON' });
        if (typeof fetch === 'function') {
          void fetch('/banks/Roland_D50.abdbank')
            .then((r) => (r?.ok ? r.arrayBuffer() : null))
            .then((buf) => { if (buf?.byteLength) wasmBridge.post({ type: 'MOUNT_BANK', binary: buf }); })
            .catch(() => {});
        }
      } else if (msg?.type === 'WASM_ERROR') audioCbs.forEach((cb) => cb('error', msg.error));
      else if (msg?.type === 'TELEMETRY') telCbs.forEach((cb) => cb(msg));
      else if (msg?.type === 'STATE_JSON' && msg.stateJson) st.applyStateJson(msg.stateJson);
    });
  }

  const sendNote = (n, v, on) => {
    if (router.getRouteMode() !== 'ext') {
      if (wasmBridge) wasmBridge.post(on ? { type: 'NOTE_ON', note: n, velocity: v } : { type: 'NOTE_OFF', note: n });
      else if (isNative) void rpc(on ? 'noteOn' : 'noteOff', on ? { note: n, velocity: v } : { note: n });
    }
    const ch = (router.getTargetMidiChannel() - 1) & 0x0f;
    router.sendExternalMidi(new Uint8Array([(on ? 0x90 : 0x80) | ch, n, on ? Math.max(1, Math.round(v * 127)) : 0]));
    if (on) midiCbs.forEach((cb) => cb('tx'));
  };

  const destroy = () => {
    gestures.destroy?.(); client.dispose?.(); nativeMidi?.destroy(); st.stop(); wasmBridge?.destroy?.();
    stateCbs.clear(); presetsCbs.clear(); telCbs.clear(); audioCbs.clear(); midiCbs.clear(); sysexCbs.clear();
  };
  return {
    isNative, isEmbedded: isNative, ...st, ...router, rpc, destroy, sendRawMidi, mountBankFromMemory,
    getState: () => ({ ...st.state, presetIndex: st.getPresetIndex(), presetName: st.getPresetName(), syxHex: st.getSyxHex() }),
    getParam: (k) => st.state[k],
    setParam: applyParamLocal,
    beginGesture: (k) => gestures.beginGesture(k),
    endGesture: (k) => gestures.endGesture(k),
    endAllGestures: () => gestures.endAllGestures(),
    setChordConfig: (cfg = {}) => {
      chordCfg.enabled = Boolean(cfg.enabled);
      chordCfg.intervals = Array.isArray(cfg.intervals) && cfg.intervals.length ? cfg.intervals.slice() : [0];
    },
    setStateJson: async (stateJson) => {
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson });
      else if (isNative) await rpc('setStateJson', { stateJson });
      st.applyStateJson(stateJson);
    },
    getStateJson: () => JSON.stringify({ preset: st.getPresetIndex(), presetName: st.getPresetName(), params: st.state, syxHex: st.getSyxHex() }),
    noteOn: (note, velocity = 0.85) => {
      const n = Math.max(0, Math.min(127, Number(note) | 0)), v = Math.max(0.01, Math.min(1, Number(velocity) || 0.85));
      const notes = chordCfg.enabled ? [...new Set(chordCfg.intervals.map((iv) => Math.max(0, Math.min(127, n + (Number(iv) | 0)))))] : [n];
      activeChordNotes.set(n, notes); notes.forEach((nn) => sendNote(nn, v, true));
    },
    noteOff: (note) => {
      const n = Math.max(0, Math.min(127, Number(note) | 0));
      (activeChordNotes.get(n) || [n]).forEach((nn) => sendNote(nn, 0, false));
      activeChordNotes.delete(n);
    },
    allNotesOff: () => {
      activeChordNotes.clear();
      if (wasmBridge) wasmBridge.post({ type: 'ALL_NOTES_OFF' }); else if (isNative) void rpc('allNotesOff', {});
      router.sendExternalMidi(new Uint8Array([0xb0 | ((router.getTargetMidiChannel() - 1) & 0x0f), 123, 0]));
    },
    setPitchBend: (v) => {
      const norm = Math.max(-1, Math.min(1, Number(v) || 0)), raw14 = Math.max(0, Math.min(16383, Math.round(8192 + norm * 8191)));
      if (isNative) void rpc('setPitchBend', { value: norm });
      else if (wasmBridge) wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xe0, raw14 & 0x7f, (raw14 >> 7) & 0x7f] });
      router.sendExternalMidi(new Uint8Array([0xe0 | ((router.getTargetMidiChannel() - 1) & 0x0f), raw14 & 0x7f, (raw14 >> 7) & 0x7f]));
    },
    setModWheel: (v) => {
      const val = Math.max(0, Math.min(1, Number(v) || 0));
      if (isNative) void rpc('setModWheel', { value: val }); else sendRawMidi([0xb0 | ((router.getTargetMidiChannel() - 1) & 0x0f), 1, Math.round(val * 127)]);
    },
    setSustainPedal: (down) => {
      if (isNative) void rpc('setSustainPedal', { down: Boolean(down) }); else sendRawMidi([0xb0 | ((router.getTargetMidiChannel() - 1) & 0x0f), 64, down ? 127 : 0]);
    },
    importSyxBuffer: async (bytes) => {
      const patches = parseD50BankBuffer(bytes);
      if (!patches.length) return [];
      if (patches.length > 1) { st.setBankPatches(patches); await st.loadFactoryPreset(0); return patches; }
      const first = patches[0];
      if (first?.syxHex) { st.setSyxHex(first.syxHex); st.setPresetName(first.name); Object.assign(st.state, unpackLa50SyxHexToFlatParams(first.syxHex)); await loadPatchHex(first.syxHex); st.emitState(); }
      return patches;
    },
    exportCurrentPatchSyxBytes: () => encodeD50HexToDt1Syx(buildD50PatchFromState(st.state, st.getSyxHex()).syxHex, router.getHardwareDeviceId()),
    exportBankSyxBytes: () => {
      const bank = st.getBankPatches?.();
      if (bank?.length > 1) return encodeD50BankSyx(bank.map((p, i) => (i === st.getPresetIndex() ? { ...p, ...buildD50PatchFromState(st.state, st.getSyxHex() || p.syxHex) } : p)), router.getHardwareDeviceId());
      return encodeD50HexToDt1Syx(buildD50PatchFromState(st.state, st.getSyxHex()).syxHex, router.getHardwareDeviceId());
    },
    setPatchOrToneName: (target, text) => {
      const clean = String(text ?? '').slice(0, target === 'patch' ? 18 : 10);
      const field = target === 'patch' ? 'patchName' : (target === 'l' ? 'l.toneName' : 'u.toneName');
      st.state[field] = clean;
      if (target === 'patch') st.setPresetName(clean);
      const sj = JSON.stringify({ [field]: clean, ...(target === 'patch' ? { presetName: clean } : {}) });
      if (wasmBridge) wasmBridge.post({ type: 'SET_STATE_JSON', stateJson: sj });
      else if (isNative) void rpc('setStateJson', { stateJson: sj });
      if (router.getRouteMode() !== 'int') router.sendExternalMidi(encodeD50NameDt1Frame(target, clean, router.getHardwareDeviceId()));
      st.emitState();
    },
    sendD50PatchDumpSysEx: () => router.sendHardwareSysEx(encodeD50HexToDt1Syx(st.getSyxHex(), router.getHardwareDeviceId())),
    setDiagnosticProbe: async (cfg) => {
      if (isNative) await rpc('setDiagnosticProbe', cfg);
      else wasmBridge?.post({ type: 'SET_PROBE', ...cfg });
    },
    initAudio: async () => (isNative ? { ok: true, mode: 'native' } : wasmBridge.initAudio()),
    getAudioMidiDevices: async () => (isNative ? (win?.__ABD_BRIDGE__?.getAudioMidiDevices ? win.__ABD_BRIDGE__.getAudioMidiDevices() : rpc('getAudioMidiDevices', {})) : null),
    setAudioMidiSettings: async (cfg) => (isNative ? (win?.__ABD_BRIDGE__?.setAudioMidiSettings ? win.__ABD_BRIDGE__.setAudioMidiSettings(cfg) : rpc('setAudioMidiSettings', cfg)) : null),
    recordSysEx: (dir, hex) => router.pushSysEx(dir, hex),
    onStateChange: (cb) => { stateCbs.add(cb); return () => stateCbs.delete(cb); },
    onPresetsChange: (cb) => { presetsCbs.add(cb); return () => presetsCbs.delete(cb); },
    onTelemetry: (cb) => { telCbs.add(cb); return () => telCbs.delete(cb); },
    onAudioStatus: (cb) => { audioCbs.add(cb); if (isNative && typeof cb === 'function') cb('ready', 'Native'); return () => audioCbs.delete(cb); },
    onMidiActivity: (cb) => { midiCbs.add(cb); return () => midiCbs.delete(cb); },
    onNativeMidiIn: (cb) => nativeMidi?.onMidiIn(cb) ?? (() => {}),
    onSysExTraffic: (cb) => { sysexCbs.add(cb); return () => sysexCbs.delete(cb); },
  };
}
