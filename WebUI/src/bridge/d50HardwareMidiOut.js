import rolandD50Contract from '@abdsynths/shared/contracts/roland_d50.json';
import { MidiTranslationEngine } from '@abdsynths/shared/contracts/MidiTranslationEngine.ts';
import { getParameterSpec } from '@abdsynths/shared/contracts/parameter-catalog';
import { D50_NAME_CHARS } from '@abdsynths/shared/components/synth-engines';
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';

const REGISTRY_BY_ID = new Map(PARAMETERS_SPEC.parameters.map((p) => [p.id, p]));
const INDEX_BY_ID = new Map(PARAMETERS_SPEC.parameters.map((p, idx) => [p.id, idx]));
const CAT_SPEC = getParameterSpec('roland_d50');
const SPEC_BY_ID = new Map((CAT_SPEC?.parameters || []).map((p) => [p.id, p]));

const LEGACY_ALIASES = Object.freeze({
  u_p1_tvaEnvT1: 'u_p1_tvaEnv_t0',
  u_p1_tvaEnvT5: 'u_p1_tvaEnv_t4',
  'u.p1.tvaEnvT1': 'u_p1_tvaEnv_t0',
  'u.p1.tvaEnvT5': 'u_p1_tvaEnv_t4',
});

export function getD50ParamIndex(key) {
  return INDEX_BY_ID.get(resolveD50ContractId(key));
}

export function resolveD50ContractId(key) {
  const k = String(key || '').trim();
  if (!k) return '';
  if (LEGACY_ALIASES[k]) return LEGACY_ALIASES[k];
  if (REGISTRY_BY_ID.has(k) || SPEC_BY_ID.has(k)) return k;
  return k.replace(/\./g, '_');
}

export function rolandChecksum7Bit(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; ++i) sum = (sum + (bytes[i] & 0x7f)) & 0x7f;
  return (128 - sum) & 0x7f;
}

export function buildD50Dt1Frame(addressBytes, payloadBytes, deviceId = 0x00) {
  const mfg = rolandD50Contract?.sysex?.manufacturerId?.[0] ?? 0x41;
  const model = rolandD50Contract?.sysex?.modelId ?? 0x14;
  const cmd = rolandD50Contract?.sysex?.dt1Command ?? 0x12;
  const body = [
    addressBytes[0] & 0x7f,
    addressBytes[1] & 0x7f,
    addressBytes[2] & 0x7f,
    ...payloadBytes.map((b) => b & 0x7f),
  ];
  return new Uint8Array([0xf0, mfg & 0x7f, deviceId & 0x7f, model & 0x7f, cmd & 0x7f, ...body, rolandChecksum7Bit(body), 0xf7]);
}

export function buildD50Rq1Frame(addressBytes, sizeBytes, deviceId = 0x00) {
  const mfg = rolandD50Contract?.sysex?.manufacturerId?.[0] ?? 0x41;
  const model = rolandD50Contract?.sysex?.modelId ?? 0x14;
  const cmd = rolandD50Contract?.sysex?.rq1Command ?? 0x11;
  const body = [
    addressBytes[0] & 0x7f, addressBytes[1] & 0x7f, addressBytes[2] & 0x7f,
    sizeBytes[0] & 0x7f, sizeBytes[1] & 0x7f, sizeBytes[2] & 0x7f,
  ];
  return new Uint8Array([0xf0, mfg & 0x7f, deviceId & 0x7f, model & 0x7f, cmd & 0x7f, ...body, rolandChecksum7Bit(body), 0xf7]);
}

export function encodeD50NameDt1Frame(target, text, deviceId = 0x00) {
  const isPatch = target === 'patch';
  const offset = isPatch ? 384 : (target === 'l' ? 320 : 128);
  const len = isPatch ? 18 : 10;
  const raw = String(text ?? '');
  const payload = new Array(len);
  for (let i = 0; i < len; ++i) {
    const ch = i < raw.length ? raw[i] : ' ';
    const idx = D50_NAME_CHARS.indexOf(ch);
    payload[i] = idx >= 0 ? idx : 0;
  }
  const addr = [(offset >> 14) & 0x7f, (offset >> 7) & 0x7f, offset & 0x7f];
  return buildD50Dt1Frame(addr, payload, deviceId);
}

export function encodeD50NrpnMessages(key, value, channel = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return [];
  const cid = resolveD50ContractId(key);
  const reg = REGISTRY_BY_ID.get(cid);
  const cat = SPEC_BY_ID.get(cid);
  const spec = reg || cat;
  if (!spec) return [];
  const idx = INDEX_BY_ID.get(cid);
  const msb = Number.isFinite(cat?.nrpnMsb) ? cat.nrpnMsb : ((idx ?? 0) >> 7) & 0x7f;
  const lsb = Number.isFinite(cat?.nrpnLsb) ? cat.nrpnLsb : ((idx ?? 0) & 0x7f);
  if (!Number.isFinite(idx) && !Number.isFinite(cat?.nrpnMsb)) return [];

  const min = reg?.min ?? cat?.domainMin ?? cat?.min ?? 0;
  const max = reg?.max ?? cat?.domainMax ?? cat?.max ?? 100;
  const norm = Math.max(0, Math.min(1, (num - min) / Math.max(1e-6, max - min)));
  const raw14 = Math.max(0, Math.min(16383, Math.round(norm * 16383)));
  const ch = (Math.max(1, Math.min(16, Number(channel) || 1)) - 1) & 0x0f;
  return [
    new Uint8Array([0xb0 | ch, 99, msb & 0x7f]),
    new Uint8Array([0xb0 | ch, 98, lsb & 0x7f]),
    new Uint8Array([0xb0 | ch, 6, (raw14 >> 7) & 0x7f]),
    new Uint8Array([0xb0 | ch, 38, raw14 & 0x7f]),
  ];
}

export function encodeD50ParamMidiMessages(key, value, { channel = 1, deviceId = 0x00, includeSysEx = true, includeNrpn = false, state = null } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num)) return [];
  const cid = resolveD50ContractId(key);
  const regSpec = REGISTRY_BY_ID.get(cid);
  const catSpec = SPEC_BY_ID.get(cid);
  const spec = regSpec || catSpec;
  const msgs = [];
  const ch = (Math.max(1, Math.min(16, Number(channel) || 1)) - 1) & 0x0f;

  if (spec && Number.isFinite(spec.cc) && spec.cc >= 0) {
    const min = regSpec?.min ?? spec.domainMin ?? spec.min ?? 0;
    const max = regSpec?.max ?? spec.domainMax ?? spec.max ?? 100;
    const norm = Math.max(0, Math.min(1, (num - min) / Math.max(1e-6, max - min)));
    msgs.push(new Uint8Array([0xb0 | ch, spec.cc & 0x7f, Math.round(norm * 127) & 0x7f]));
  }

  const bp = catSpec?.binaryPacking;
  if (includeSysEx && bp && Number.isInteger(bp.byteOffset)) {
    const off = bp.byteOffset;
    const addr = [(off >> 14) & 0x7f, (off >> 7) & 0x7f, off & 0x7f];
    let rawByte = 0;
    if (bp.encoding === 'Bit') {
      const tone = cid.startsWith('l_') ? 'l' : 'u';
      const p1On = cid.endsWith('_p1_enabled') ? (num >= 0.5) : ((state?.[`${tone}.p1.enabled`] ?? 1) >= 0.5);
      const p2On = cid.endsWith('_p2_enabled') ? (num >= 0.5) : ((state?.[`${tone}.p2.enabled`] ?? 1) >= 0.5);
      rawByte = (p1On ? 1 : 0) | (p2On ? 2 : 0);
    } else {
      const meta = MidiTranslationEngine.normalizeEntry(catSpec);
      rawByte = MidiTranslationEngine.evalDomainToWire(meta, num);
    }
    msgs.push(buildD50Dt1Frame(addr, [Math.max(0, Math.min(127, Math.round(rawByte)))], deviceId));
  } else if (includeNrpn) {
    msgs.push(...encodeD50NrpnMessages(cid, num, channel));
  }
  return msgs;
}
