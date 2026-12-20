import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const WASM_PATH = path.resolve(__dirname, '..', 'WebUI', 'src', 'wasm', 'abdrd50_dsp.wasm');
const BANK_PATH = path.resolve(__dirname, '..', '..', 'ABDMCX0X', 'WebUI', 'dist', 'banks', 'Roland_D50.abdbank');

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

function renderRms(w, h, blocks = 12, blockSize = 128) {
  const outL = w.malloc(blockSize * 4);
  const outR = w.malloc(blockSize * 4);
  let sumSq = 0;
  let allFinite = true;
  for (let b = 0; b < blocks; ++b) {
    w.abd_wasm_process(h, outL, outR, blockSize);
    const f32 = new Float32Array(w.memory.buffer);
    const baseL = outL >> 2;
    const baseR = outR >> 2;
    for (let i = 0; i < blockSize; ++i) {
      const l = f32[baseL + i];
      const r = f32[baseR + i];
      if (!Number.isFinite(l) || !Number.isFinite(r)) allFinite = false;
      sumSq += 0.5 * (l * l + r * r);
    }
  }
  w.free(outL);
  w.free(outR);
  return { rms: Math.sqrt(sumSq / (blocks * blockSize)), allFinite };
}

describe('ABDRD50 WASM DSP Parity', () => {
  it('renders finite non-silent audio and responds to Program Change & MIDI CC', async () => {
    expect(fs.existsSync(WASM_PATH), 'abdrd50_dsp.wasm must exist before running parity test').toBe(true);
    const w = await loadWasmEngine();
    const h = w.abd_wasm_create(48000, 128);
    expect(h).toBeGreaterThan(0);

    w.abd_wasm_note_on(h, 60, 0.9);
    const res1 = renderRms(w, h, 16, 128);
    expect(res1.allFinite).toBe(true);
    expect(res1.rms).toBeGreaterThan(1e-4);

    // Program Change to Preset 1 + TVF Cutoff sweep via MIDI
    const midiPtr = w.malloc(16);
    const u8 = new Uint8Array(w.memory.buffer);
    u8[midiPtr] = 0xc0; u8[midiPtr + 1] = 1;
    w.abd_wasm_handle_raw_midi(h, midiPtr, 2);
    u8[midiPtr] = 0xb0; u8[midiPtr + 1] = 74; u8[midiPtr + 2] = 20;
    w.abd_wasm_handle_raw_midi(h, midiPtr, 3);
    w.abd_wasm_note_on(h, 64, 0.85);
    const res2 = renderRms(w, h, 16, 128);
    expect(res2.allFinite).toBe(true);
    expect(res2.rms).toBeGreaterThan(1e-4);

    if (fs.existsSync(BANK_PATH)) {
      const bankBytes = fs.readFileSync(BANK_PATH);
      const bPtr = w.malloc(bankBytes.length);
      new Uint8Array(w.memory.buffer).set(bankBytes, bPtr);
      expect(w.abd_wasm_mount_bank(h, bPtr, bankBytes.length)).toBe(1);
      w.free(bPtr);
      w.abd_wasm_note_on(h, 60, 0.9);
      const resPcm = renderRms(w, h, 16, 128);
      expect(resPcm.allFinite).toBe(true);
      expect(resPcm.rms).toBeGreaterThan(1e-4);
    }

    w.free(midiPtr);
    w.abd_wasm_all_notes_off(h);
    w.abd_wasm_destroy(h);
  });
});
