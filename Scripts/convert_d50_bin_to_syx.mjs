#!/usr/bin/env node
/**
 * @file convert_d50_bin_to_syx.mjs
 * @brief Converts Roland D-50 KoaBankFile00003PG-D50 (.bin) banks into standard 64-patch DT1 .syx banks.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SUITE = path.resolve(HERE, '..', '..');
const HEADER = 'KoaBankFile00003PG-D50';
const RECORD_SIZE = 468;
const D50_NAME_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz1234567890-';
const BLOCK_MAP = [[20, 0], [84, 64], [276, 128], [148, 192], [212, 256], [340, 320], [404, 384]];
const BANK_NAMES = {
  '1 Preset.bin': 'Roland_D50_Bank1_PN00_Factory.syx',
  '2 Preset.bin': 'Roland_D50_Bank2_PN01.syx',
  '3 Preset.bin': 'Roland_D50_Bank3_PN02.syx',
  '4 Preset.bin': 'Roland_D50_Bank4_PN03.syx',
  '5 Preset.bin': 'Roland_D50_Bank5_PN04.syx',
  '6 Preset.bin': 'Roland_D50_Bank6_PN05.syx',
};

function encodeAsciiNames(patch448) {
  for (const [start, len] of [[128, 10], [320, 10], [384, 18]]) {
    for (let i = 0; i < len; i += 1) {
      const code = patch448[start + i];
      if (code === 0) {
        patch448.fill(0, start + i, start + len);
        break;
      }
      const idx = D50_NAME_CHARS.indexOf(String.fromCharCode(code));
      patch448[start + i] = idx >= 0 ? idx : 0;
    }
  }
}

function decodeD50String(buf, start, len) {
  let s = '';
  for (let i = 0; i < len; i += 1) s += D50_NAME_CHARS[buf[start + i] & 63] || ' ';
  return s.trimEnd();
}

function encodeDt1BankSyx(raw448Bank) {
  const chunks = [];
  for (let off = 0; off < raw448Bank.length; off += 256) {
    const n = Math.min(256, raw448Bank.length - off);
    const addr = 0x8000 + off;
    const frame = new Uint8Array(10 + n);
    frame[0] = 0xf0; frame[1] = 0x41; frame[2] = 0x00; frame[3] = 0x14; frame[4] = 0x12;
    frame[5] = (addr >> 14) & 0x7f; frame[6] = (addr >> 7) & 0x7f; frame[7] = addr & 0x7f;
    let sum = frame[5] + frame[6] + frame[7];
    for (let k = 0; k < n; k += 1) {
      const b = raw448Bank[off + k] & 0x7f;
      frame[8 + k] = b;
      sum += b;
    }
    frame[8 + n] = (128 - (sum % 128)) & 0x7f;
    frame[9 + n] = 0xf7;
    chunks.push(frame);
  }
  return Buffer.concat(chunks);
}

const args = process.argv.slice(2);
const arg = (flag, fallback) => { const idx = args.indexOf(flag); return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback; };
const inDir = arg('--in', 'C:\\Program Files\\Roland\\D-50\\Patch');
const outDir = arg('--out', path.join(SUITE, 'WORKING FOLDER', 'ABDSynths', 'ABDRD50', 'Banks', 'User'));

const sources = fs.statSync(inDir).isDirectory()
  ? fs.readdirSync(inDir).filter((f) => /\.bin$/i.test(f)).sort().map((f) => path.join(inDir, f))
  : [inDir];

fs.mkdirSync(outDir, { recursive: true });
let total = 0;
for (const src of sources) {
  const bytes = fs.readFileSync(src);
  if (bytes.subarray(0, HEADER.length).toString('ascii') !== HEADER) continue;
  const count = Math.min(64, Math.floor((bytes.length - HEADER.length) / RECORD_SIZE));
  const raw448 = new Uint8Array(count * 448);
  const firstNames = [];
  for (let i = 0; i < count; i += 1) {
    const rec = bytes.subarray(HEADER.length + i * RECORD_SIZE, HEADER.length + (i + 1) * RECORD_SIZE);
    const dst = raw448.subarray(i * 448, (i + 1) * 448);
    for (const [sOff, dOff] of BLOCK_MAP) dst.set(rec.subarray(sOff, sOff + 64), dOff);
    encodeAsciiNames(dst);
    if (i < 3) firstNames.push(decodeD50String(dst, 384, 18));
  }
  const base = path.basename(src);
  const outName = BANK_NAMES[base] || `${path.parse(base).name.replace(/[^A-Za-z0-9_-]/g, '_')}.syx`;
  fs.writeFileSync(path.join(outDir, outName), encodeDt1BankSyx(raw448));
  total += count;
  console.log(`${base} -> ${outName} (${count} patches: ${firstNames.join(', ')})`);
}
console.log(`Total converted: ${total} patches across ${sources.length} .syx banks -> ${outDir}`);
