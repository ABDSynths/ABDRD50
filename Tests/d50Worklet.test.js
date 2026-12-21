import { beforeAll, describe, expect, it } from 'vitest';

let Processor = null;

beforeAll(async () => {
  globalThis.AudioWorkletProcessor = class {
    constructor() { this.port = { messages: [], postMessage: (msg) => this.port.messages.push(msg) }; }
  };
  globalThis.registerProcessor = (_name, cls) => { Processor = cls; };
  await import('../WebUI/src/wasm/d50Worklet.js');
});

function makeProcessor(buffer) {
  const p = new Processor();
  const calls = [];
  let pass = 0;
  p.isReady = true;
  p.handle = 1;
  p.outLPtr = 0;
  p.outRPtr = 512 * 4;
  p.HEAPF32 = new Float32Array(buffer);
  p.HEAPU8 = new Uint8Array(buffer);
  p.wasm = {
    memory: { buffer },
    abd_wasm_process: (_h, lPtr, rPtr, n) => {
      calls.push(n);
      ++pass;
      const f = new Float32Array(buffer);
      for (let i = 0; i < n; ++i) {
        f[(lPtr >> 2) + i] = pass * 1000 + i;
        f[(rPtr >> 2) + i] = pass * 1000 + i + 500;
      }
    },
  };
  return { p, calls };
}

describe('D50 Worklet', () => {
  it('renders buffers larger than 512 samples in 512-sample blocks', () => {
    const buffer = new ArrayBuffer(4096 * 4);
    const { p, calls } = makeProcessor(buffer);
    const outL = new Float32Array(1537);
    const outR = new Float32Array(1537);
    expect(p.process([], [[outL, outR]])).toBe(true);
    expect(calls).toEqual([512, 512, 512, 1]);
    expect(outL[0]).toBe(1000);
    expect(outL[511]).toBe(1511);
    expect(outL[512]).toBe(2000);
    expect(outL[1023]).toBe(2511);
    expect(outL[1024]).toBe(3000);
    expect(outL[1535]).toBe(3511);
    expect(outL[1536]).toBe(4000);
    expect(outR[0]).toBe(1500);
    expect(outR[1023]).toBe(3011);
    expect(outR[1536]).toBe(4500);
    expect(p.port.messages.length).toBe(0);
  });

  it('round-trips non-ASCII UTF-8 text read and write paths', () => {
    const buffer = new ArrayBuffer(256);
    const { p } = makeProcessor(buffer);
    const text = 'D-50 — ñ';
    const expected = new TextEncoder().encode(text);
    p._writeText(8, 128, text);
    const actual = new Uint8Array(buffer, 8, expected.length);
    expect(Array.from(actual)).toEqual(Array.from(expected));
    expect(new Uint8Array(buffer)[8 + expected.length]).toBe(0);
    expect(p._readCStr(8)).toBe(text);

    p._writeText(160, 3, 'Añ');
    expect(p._readCStr(160)).toBe('A');
  });

  it('preserves UTF-8 in STATE_JSON messages from WASM', () => {
    const buffer = new ArrayBuffer(256);
    const { p } = makeProcessor(buffer);
    const json = '{"presetName":"Órgano — ñ"}';
    new Uint8Array(buffer).set(new TextEncoder().encode(json), 16);
    p.wasm.abd_wasm_get_state_json = () => 16;
    p.handleMessage({ type: 'GET_STATE_JSON' });
    expect(p.port.messages).toEqual([{ type: 'STATE_JSON', stateJson: json }]);
  });
});
