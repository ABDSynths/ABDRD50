import { D50_NAME_CHARS, parseD50SyxBuffer } from '@abdsynths/shared/components/synth-engines';

const HEADER = 'KoaBankFile00003PG-D50';
const RECORD_SIZE = 468;
const SLOT_COUNT = 64;

// [sourceOffsetIn468, destOffsetIn448]
const BLOCK_MAP = [
  [20, 0],   // Upper Partial 1
  [84, 64],  // Upper Partial 2
  [276, 128], // Upper Common
  [148, 192], // Lower Partial 1
  [212, 256], // Lower Partial 2
  [340, 320], // Lower Common
  [404, 384], // Patch Common
];

function toBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return new Uint8Array(0);
}

function encodeAsciiNamesToD50(patch448) {
  const encodeRange = (start, len) => {
    for (let i = 0; i < len; i += 1) {
      const code = patch448[start + i];
      if (code === 0) {
        for (let k = i; k < len; k += 1) patch448[start + k] = 0;
        break;
      }
      const idx = D50_NAME_CHARS.indexOf(String.fromCharCode(code));
      patch448[start + i] = idx >= 0 ? idx : 0;
    }
  };
  encodeRange(128, 10);
  encodeRange(320, 10);
  encodeRange(384, 18);
}

export function isD50KoaBin(input) {
  const bytes = toBytes(input);
  if (bytes.length < HEADER.length + RECORD_SIZE) return false;
  for (let i = 0; i < HEADER.length; i += 1) {
    if (bytes[i] !== HEADER.charCodeAt(i)) return false;
  }
  return true;
}

export function convertD50KoaBinToRaw448Bank(input) {
  const bytes = toBytes(input);
  if (!isD50KoaBin(bytes)) return new Uint8Array(0);
  const count = Math.min(SLOT_COUNT, Math.floor((bytes.length - HEADER.length) / RECORD_SIZE));
  const out = new Uint8Array(count * 448);
  for (let i = 0; i < count; i += 1) {
    const rec = bytes.subarray(HEADER.length + i * RECORD_SIZE, HEADER.length + (i + 1) * RECORD_SIZE);
    const dst = out.subarray(i * 448, (i + 1) * 448);
    for (const [srcOff, dstOff] of BLOCK_MAP) {
      dst.set(rec.subarray(srcOff, srcOff + 64), dstOff);
    }
    encodeAsciiNamesToD50(dst);
  }
  return out;
}

export function parseD50BankBuffer(input) {
  const bytes = toBytes(input);
  if (isD50KoaBin(bytes)) return parseD50SyxBuffer(convertD50KoaBinToRaw448Bank(bytes));
  return parseD50SyxBuffer(bytes);
}
