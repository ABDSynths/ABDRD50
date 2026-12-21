import { LA50_FACTORY_NAMES, unpackLa50SyxHexToFlatParams } from '@abdsynths/shared/components/synth-engines';
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';
import { parseRpcResult } from './rpcResult.js';

export function buildInitialD50Presets() {
  return LA50_FACTORY_NAMES.map((name, index) => ({ index, name, categoryId: 0 }));
}

export function createD50BridgeState({ specs, rpc, isNative, wasmBridge, autoStart, onLoadPatchHex, onState, onPresets, onTelemetry }) {
  const state = { patchName: LA50_FACTORY_NAMES[0] || 'Fantasia', 'u.toneName': 'Upper', 'l.toneName': 'Lower' };
  for (const p of PARAMETERS_SPEC.parameters) {
    const key = (p.id.startsWith('u_') || p.id.startsWith('l_')) ? p.id.replace(/_/g, '.') : p.id;
    state[key] = p.default ?? 0;
  }
  for (const [key, sp] of Object.entries(specs)) {
    if (!(key in state)) state[key] = sp?.defaultValue ?? 0;
  }
  let presetIndex = 0;
  let presetName = LA50_FACTORY_NAMES[0] || 'Fantasia';
  let syxHex = '';
  let factoryPresets = buildInitialD50Presets();
  let bankPatches = null;
  let pollTimer = null;
  let pollStopped = false;
  const activePresets = () => (bankPatches
    ? bankPatches.map((p, index) => ({ index, name: p.name || `Patch ${index + 1}`, categoryId: 0, syxHex: p.syxHex }))
    : factoryPresets);

  const getPresetName = () => presetName || activePresets()[presetIndex]?.name || `Patch ${presetIndex + 1}`;
  const emitState = () => onState({ ...state, presetIndex, presetName: getPresetName(), syxHex });
  const emitPresets = () => onPresets(activePresets());
  const toNumberOrNaN = (v) => (v === null || v === undefined || v === '' ? Number.NaN : Number(v));

  const applyStateJson = (raw) => {
    try {
      const obj = parseRpcResult(raw);
      if (typeof obj?.syxHex === 'string' && obj.syxHex.length >= 896) {
        Object.assign(state, unpackLa50SyxHexToFlatParams(obj.syxHex));
        syxHex = obj.syxHex;
      }
      const src = obj?.params && typeof obj.params === 'object' ? obj.params : obj;
      if (!src || typeof src !== 'object') return;
      for (const [k, v] of Object.entries(src)) {
        if (k !== 'preset' && typeof v === 'number' && Number.isFinite(v)) state[k] = v;
        else if ((k === 'patchName' || k === 'u.toneName' || k === 'l.toneName') && typeof v === 'string') state[k] = v;
      }
      if (typeof obj?.presetName === 'string' && obj.presetName) presetName = obj.presetName;
      const pIdx = toNumberOrNaN(obj?.presetIndex ?? obj?.preset);
      if (Number.isFinite(pIdx)) presetIndex = pIdx;
      emitState();
    } catch { /* ignore */ }
  };

  const refreshNativePresets = async () => {
    if (!isNative) return;
    try {
      const obj = parseRpcResult(await rpc('getFactoryPresets', {}));
      if (Array.isArray(obj?.presets) && obj.presets.length > 0) {
        factoryPresets = obj.presets;
        emitPresets();
        emitState();
      }
    } catch { /* ignore */ }
  };

  const pollTelemetry = async () => {
    pollTimer = null;
    if (pollStopped) return;
    const hidden = typeof document !== 'undefined' && document.hidden === true;
    if (!hidden) {
      try {
        const tel = parseRpcResult(await rpc('getTelemetryJson', {}));
        if (tel && !pollStopped) onTelemetry(tel);
      } catch { /* ignore */ }
    }
    if (!pollStopped) pollTimer = setTimeout(pollTelemetry, hidden ? 250 : 60);
  };

  const startNativeSync = () => {
    if (!isNative || pollTimer || typeof setTimeout !== 'function') return;
    pollStopped = false;
    void refreshNativePresets();
    void rpc('getStateJson', {}).then((res) => applyStateJson(res)).catch(() => {});
    pollTimer = setTimeout(pollTelemetry, 60);
  };

  if (isNative && autoStart !== false) startNativeSync();

  const loadFactoryPreset = async (idx) => {
    const list = activePresets();
    const clamped = Math.max(0, Math.min(list.length - 1, Number(idx) || 0));
    const item = list[clamped];
    presetIndex = clamped;
    presetName = item?.name || `Patch ${clamped + 1}`;
    if (item?.syxHex) {
      syxHex = item.syxHex;
      Object.assign(state, unpackLa50SyxHexToFlatParams(item.syxHex));
      if (onLoadPatchHex) await onLoadPatchHex(item.syxHex);
    } else if (wasmBridge) {
      wasmBridge.post({ type: 'RAW_MIDI', bytes: [0xc0, clamped & 0x7f] });
      wasmBridge.post({ type: 'GET_STATE_JSON' });
    } else if (isNative) {
      const res = await rpc('loadFactoryPreset', { index: clamped });
      applyStateJson(res);
    }
    emitState();
    return true;
  };

  const setBankPatches = (patches) => {
    bankPatches = Array.isArray(patches) && patches.length ? patches.slice(0, 64).map((p, index) => ({
      index, name: p?.name || `Patch ${index + 1}`, syxHex: p?.syxHex || '',
    })) : null;
    presetIndex = 0;
    emitPresets();
  };
  const getBankPatches = () => (bankPatches ? bankPatches.map((p) => ({ ...p })) : null);

  const stop = () => {
    pollStopped = true;
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  };

  return {
    state,
    getPresetIndex: () => presetIndex,
    getPresetName,
    getSyxHex: () => syxHex,
    setSyxHex: (hex) => { syxHex = String(hex || ''); },
    setPresetName: (nm) => { if (nm) presetName = String(nm); },
    getFactoryPresetMeta: () => activePresets(),
    listFactoryPresets: () => activePresets().map((p) => p.name),
    setBankPatches,
    getBankPatches,
    applyStateJson,
    refreshNativePresets,
    startNativeSync,
    loadFactoryPreset,
    emitState,
    stop,
  };
}
