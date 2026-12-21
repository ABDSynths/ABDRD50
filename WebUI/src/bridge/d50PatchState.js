/**
 * ABDRD50 -- bridge/d50PatchState.js
 * Escribe el estado plano actual (cambios hechos en la UI) sobre el bloque de
 * 448 bytes de un patch D-50. Inversa de unpackLa50SyxHexToFlatParams.
 */
import { D50_NAME_CHARS } from '@abdsynths/shared/components/synth-engines';

const PARTIAL_FIELDS = [
  ['coarse', 0, 72], ['fine', 1, 100], ['keyfollow', 2, 16], ['wgLfoMode', 3, 3], ['wgPenvMode', 4, 2],
  ['wgBendMode', 5, 2], ['waveform', 6, 1], ['pcmWave', 7, 255], ['pulseWidth', 8, 100], ['pwVelocity', 9, 14],
  ['pwLfoSelect', 10, 5], ['pwLfoDepth', 11, 100], ['pwAftertouch', 12, 14], ['tvfCutoff', 13, 100],
  ['tvfResonance', 14, 30], ['tvfKeyfollow', 15, 14], ['tvfBiasPoint', 16, 127], ['tvfBiasLevel', 17, 14],
  ['tvfEnvDepth', 18, 100], ['tvfEnvVelo', 19, 100], ['tvfEnvDepthKf', 20, 4], ['tvfEnv.timeKf', 21, 4],
  ['tvfLfoSelect', 32, 5], ['tvfLfoDepth', 33, 100], ['tvfAftertouch', 34, 14], ['tvaLevel', 35, 100],
  ['tvaVeloRange', 36, 100], ['tvaBiasPoint1', 37, 127], ['tvaBiasLevel1', 38, 12],
  ['tvaEnv.velKf', 49, 4], ['tvaEnv.timeKf', 50, 4], ['tvaLfoSelect', 51, 5], ['tvaLfoDepth', 52, 100], ['tvaAftertouch', 53, 14],
];

const COMMON_FIELDS = [
  ['structure', 10, 6], ['pitchEnv.veloMode', 11, 2], ['pitchEnv.timeKf', 12, 4], ['pmodLfoDepth', 22, 100],
  ['pmodLever', 23, 100], ['pmodAftertouch', 24, 100], ['lowEqFreq', 37, 15], ['highEqFreq', 39, 21],
  ['highEqQ', 40, 8], ['chorusType', 42, 7], ['chorusRate', 43, 100], ['chorusDepth', 44, 100],
  ['chorusBalance', 45, 100], ['balance', 47, 100],
];

function hexToBytes448(hex) {
  const out = new Uint8Array(448);
  if (typeof hex !== 'string' || hex.length < 896) return out;
  for (let i = 0; i < 448; i++) {
    const v = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isFinite(v)) out[i] = v & 0x7f;
  }
  return out;
}

function bytesToHex(bytes) {
  let h = '';
  for (let i = 0; i < bytes.length; i++) h += (bytes[i] & 0xff).toString(16).padStart(2, '0').toUpperCase();
  return h;
}

function readNumber(state, key) {
  if (!state) return undefined;
  let v = state[key];
  if (v === undefined || v === null || v === '') {
    const alt = key.replace(/\./g, '_');
    if (alt !== key) v = state[alt];
  }
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function clampInt(v, lo, hi) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function setByte(raw, off, state, key, lo, hi) {
  const v = readNumber(state, key);
  if (v !== undefined) raw[off] = clampInt(v, lo, hi);
}

function writeName(raw, offset, text, len) {
  const s = String(text ?? '');
  for (let i = 0; i < len; i++) {
    const idx = i < s.length ? D50_NAME_CHARS.indexOf(s[i]) : D50_NAME_CHARS.indexOf(' ');
    raw[offset + i] = idx >= 0 ? idx : 0;
  }
}

function applyPartial(raw, base, state, pre) {
  for (const [k, idx, mx] of PARTIAL_FIELDS) setByte(raw, base + idx, state, `${pre}.${k}`, 0, mx);
  for (let k = 0; k < 5; k++) {
    setByte(raw, base + 22 + k, state, `${pre}.tvfEnv.t${k}`, 0, 100);
    setByte(raw, base + 39 + k, state, `${pre}.tvaEnv.t${k}`, 0, 100);
  }
  for (let k = 0; k < 4; k++) {
    setByte(raw, base + 27 + k, state, `${pre}.tvfEnv.l${k}`, 0, 100);
    setByte(raw, base + 44 + k, state, `${pre}.tvaEnv.l${k}`, 0, 100);
  }
  setByte(raw, base + 31, state, `${pre}.tvfEnv.end`, 0, 1);
  setByte(raw, base + 48, state, `${pre}.tvaEnv.end`, 0, 1);
}

function applyTone(raw, base, state, tp) {
  for (const [k, idx, mx] of COMMON_FIELDS) setByte(raw, base + idx, state, `${tp}.${k}`, 0, mx);
  for (let k = 0; k < 4; k++) setByte(raw, base + 13 + k, state, `${tp}.pitchEnv.t${k}`, 0, 50);
  for (let k = 0; k < 5; k++) setByte(raw, base + 17 + k, state, `${tp}.pitchEnv.l${k}`, 0, 100);
  for (let i = 0; i < 3; i++) {
    const l = base + 25 + i * 4;
    setByte(raw, l, state, `${tp}.lfo${i}.wave`, 0, 3);
    setByte(raw, l + 1, state, `${tp}.lfo${i}.rate`, 0, 100);
    setByte(raw, l + 2, state, `${tp}.lfo${i}.delay`, 0, 100);
    setByte(raw, l + 3, state, `${tp}.lfo${i}.sync`, 0, 2);
  }
  const lowGain = readNumber(state, `${tp}.lowEqGain`);
  if (lowGain !== undefined) raw[base + 38] = clampInt(lowGain, -12, 12) + 12;
  const highGain = readNumber(state, `${tp}.highEqGain`);
  if (highGain !== undefined) raw[base + 41] = clampInt(highGain, -12, 12) + 12;
  const muteVal = readNumber(state, `${tp}.partialMute`);
  let mute = muteVal === undefined ? (raw[base + 46] & 3) : clampInt(muteVal, 0, 3);
  const p1 = readNumber(state, `${tp}.p1.enabled`);
  const p2 = readNumber(state, `${tp}.p2.enabled`);
  if (p1 !== undefined) mute = (mute & ~1) | (p1 >= 0.5 ? 1 : 0);
  if (p2 !== undefined) mute = (mute & ~2) | (p2 >= 0.5 ? 2 : 0);
  raw[base + 46] = mute;
  const toneName = state?.[`${tp}.toneName`] ?? state?.[`${tp}_toneName`];
  if (typeof toneName === 'string') writeName(raw, base, toneName, 10);
}

/** Devuelve { rawBytes, syxHex } del patch con el estado UI aplicado encima. */
export function buildD50PatchFromState(state, baseHex = '') {
  const raw = hexToBytes448(baseHex);
  applyPartial(raw, 0, state, 'u.p1');
  applyPartial(raw, 64, state, 'u.p2');
  applyTone(raw, 128, state, 'u');
  applyPartial(raw, 192, state, 'l.p1');
  applyPartial(raw, 256, state, 'l.p2');
  applyTone(raw, 320, state, 'l');
  if (typeof state?.patchName === 'string') writeName(raw, 384, state.patchName, 18);

  const kmRaw = readNumber(state, 'keyModeRaw');
  const km = readNumber(state, 'keyMode');
  if (kmRaw !== undefined || km !== undefined) {
    const baseR = raw[402];
    const derived = (k) => ((k === 1 || k === 4) ? 1 : ((k === 2 || k >= 5) ? 2 : 0));
    let kmVal = kmRaw ?? km;
    if (kmRaw !== undefined && km !== undefined && kmRaw === baseR && km !== derived(baseR)) kmVal = km;
    raw[402] = clampInt(kmVal, 0, 8);
  }
  const sp = readNumber(state, 'splitPoint');
  if (sp !== undefined) raw[403] = clampInt(sp - 36, 0, 60);
  setByte(raw, 404, state, 'portaMode', 0, 2);
  setByte(raw, 405, state, 'holdMode', 0, 2);
  const uShift = readNumber(state, 'u.keyShift');
  if (uShift !== undefined) raw[406] = clampInt(uShift + 24, 0, 48);
  const lShift = readNumber(state, 'l.keyShift');
  if (lShift !== undefined) raw[407] = clampInt(lShift + 24, 0, 48);
  setByte(raw, 408, state, 'u.masterFine', 0, 100);
  setByte(raw, 409, state, 'l.masterFine', 0, 100);
  setByte(raw, 410, state, 'bendRange', 0, 12);
  const afterBend = readNumber(state, 'afterBend');
  if (afterBend !== undefined) raw[411] = clampInt(afterBend + 12, 0, 24);
  setByte(raw, 412, state, 'portaTime', 0, 100);
  setByte(raw, 413, state, 'outputMode', 0, 3);
  setByte(raw, 414, state, 'reverbType', 0, 31);
  setByte(raw, 415, state, 'reverbBalance', 0, 100);
  setByte(raw, 416, state, 'totalVolume', 0, 100);
  setByte(raw, 417, state, 'upperBalance', 0, 100);
  setByte(raw, 418, state, 'chaseMode', 0, 2);
  setByte(raw, 419, state, 'chaseLevel', 0, 100);
  setByte(raw, 420, state, 'chaseTime', 0, 100);
  const portaSwitch = readNumber(state, 'portaSwitch');
  if (portaSwitch !== undefined) raw[425] = portaSwitch >= 0.5 ? 1 : 0;

  return { rawBytes: raw, syxHex: bytesToHex(raw) };
}
