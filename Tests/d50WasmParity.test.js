import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const WASM_PATH = path.join(ROOT, 'WebUI', 'src', 'wasm', 'abdrd50_dsp.wasm');
const BANK_PATH = path.resolve(ROOT, '..', 'ABDMCX0X', 'WebUI', 'dist', 'banks', 'Roland_D50.abdbank');
const BLOCK = 256;
const BLOCKS = 16;
const SAMPLE_COUNT = BLOCK * BLOCKS * 2;

async function loadWasmEngine() {
  const bytes = fs.readFileSync(WASM_PATH);
  let memory = null;
  const base = {
    emscripten_notify_memory_growth: () => {},
    emscripten_resize_heap: (r) => {
      const o = memory ? memory.buffer.byteLength : 0;
      const pages = Math.max(1, Math.ceil((r - o) / 65536));
      try { memory.grow(pages); return 1; } catch { return 0; }
    },
    clock_time_get: (_c, _p, pt) => {
      if (memory && pt) new DataView(memory.buffer).setBigUint64(pt, 0n, true);
      return 0;
    },
  };
  const proxy = new Proxy(base, { get: (t, p) => (p in t ? t[p] : () => 0) });
  const mod = await WebAssembly.compile(bytes);
  const imports = { env: proxy, wasi_snapshot_preview1: proxy, a: proxy };
  for (const imp of WebAssembly.Module.imports(mod)) {
    if (!(imp.module in imports)) imports[imp.module] = proxy;
  }
  const inst = await WebAssembly.instantiate(mod, imports);
  const w = inst.exports;
  memory = w.memory;
  if (w.__wasm_call_ctors) w.__wasm_call_ctors();
  else w._initialize?.();
  return w;
}

function wasmScenario(w) {
  const h = w.abd_wasm_create(48000, BLOCK);
  expect(h).toBeGreaterThan(0);
  if (fs.existsSync(BANK_PATH)) {
    const bank = fs.readFileSync(BANK_PATH);
    const ptr = w.malloc(bank.length);
    new Uint8Array(w.memory.buffer).set(bank, ptr);
    expect(w.abd_wasm_mount_bank(h, ptr, bank.length)).toBe(1);
    w.free(ptr);
  }
  const midiPtr = w.malloc(32);
  const send = (...bytes) => {
    new Uint8Array(w.memory.buffer).set(bytes, midiPtr);
    w.abd_wasm_handle_raw_midi(h, midiPtr, bytes.length);
  };
  const outPtr = w.malloc(BLOCK * 4);
  const outRPtr = w.malloc(BLOCK * 4);
  send(0xC0, 0);
  send(0xB0, 74, 64);
  w.abd_wasm_note_on(h, 60, 0.9);
  const out = [];
  for (let b = 0; b < BLOCKS; ++b) {
    if (b === 8) send(0xE0, 0x40, 0x60);
    if (b === 10) send(0xD0, 0x50);
    if (b === 12) w.abd_wasm_note_off(h, 60);
    expect(w.abd_wasm_process(h, outPtr, outRPtr, BLOCK)).toBe(1);
    const l = new Float32Array(w.memory.buffer, outPtr, BLOCK);
    const r = new Float32Array(w.memory.buffer, outRPtr, BLOCK);
    for (let i = 0; i < BLOCK; ++i) out.push(l[i], r[i]);
  }
  w.free(midiPtr);
  w.free(outPtr);
  w.free(outRPtr);
  w.abd_wasm_destroy(h);
  return out;
}

function findNativeParity() {
  const names = process.platform === 'win32'
    ? ['Build/Release/ABDRD50_NativeParity.exe']
    : ['build/Release/ABDRD50_NativeParity', 'build/ABDRD50_NativeParity'];
  const candidates = [
    process.env.ABDRD50_NATIVE_PARITY,
    ...['build_headless', 'build-dry', 'build'].flatMap((dir) =>
      names.flatMap((name) => [
        path.join(ROOT, dir, path.dirname(name) === 'Build/Release' ? 'Release' : path.dirname(name), path.basename(name)),
        path.join(ROOT, dir, path.basename(name)),
      ])),
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function nativeScenario(nativeExe) {
  const stdout = execFileSync(nativeExe, [], { cwd: ROOT, encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 });
  const line = stdout.split(/\r?\n/).find((row) => row.startsWith('SAMPLES_HEX '));
  expect(line, 'native parity binary must print SAMPLES_HEX').toBeTruthy();
  const hex = line.slice('SAMPLES_HEX '.length).trim();
  expect(hex.length).toBe(SAMPLE_COUNT * 8);
  const bytes = Buffer.from(hex, 'hex');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; ++i) out[i] = view.getFloat32(i * 4, false);
  return out;
}

function compareSamples(wasm, native) {
  let maxDiff = 0;
  let sumW = 0;
  let sumN = 0;
  let sumDiff = 0;
  let dot = 0;
  for (let i = 0; i < wasm.length; ++i) {
    const x = wasm[i];
    const y = native[i];
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(y)).toBe(true);
    const d = Math.abs(x - y);
    if (d > maxDiff) maxDiff = d;
    sumW += x * x;
    sumN += y * y;
    sumDiff += d * d;
    dot += x * y;
  }
  return {
    rmsWasm: Math.sqrt(sumW / wasm.length),
    rmsNative: Math.sqrt(sumN / native.length),
    maxDiff,
    rmsDiff: Math.sqrt(sumDiff / wasm.length),
    correlation: dot / Math.sqrt((sumW * sumN) || 1),
  };
}

describe('ABDRD50 WASM/Native DSP Parity', () => {
  it('matches native audio for the same MIDI and bank scenario', async () => {
    expect(fs.existsSync(WASM_PATH), 'abdrd50_dsp.wasm must exist before running parity test').toBe(true);
    const nativeExe = findNativeParity();
    expect(nativeExe, 'ABDRD50_NativeParity must exist; build it with CMake first').toBeTruthy();

    const native = nativeScenario(nativeExe);
    const wasm = wasmScenario(await loadWasmEngine());
    expect(wasm.length).toBe(SAMPLE_COUNT);
    expect(native.length).toBe(SAMPLE_COUNT);

    const stats = compareSamples(wasm, native);
    expect(stats.rmsWasm).toBeGreaterThan(1e-4);
    expect(stats.rmsNative).toBeGreaterThan(1e-4);
    expect(stats.correlation).toBeGreaterThan(0.99999);
    expect(stats.rmsDiff).toBeLessThan(1e-5);
    expect(stats.maxDiff).toBeLessThan(1e-4);
  });
});
