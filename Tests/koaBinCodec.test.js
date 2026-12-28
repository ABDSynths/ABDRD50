import { describe, expect, it } from 'vitest';
import { convertD50KoaBinToRaw448Bank, isD50KoaBin, parseD50BankBuffer } from '../WebUI/src/bridge/d50KoaBinCodec.js';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';

function makeD50KoaBin(names) {
  const header = 'KoaBankFile00003PG-D50';
  const recSize = 468;
  const buf = new Uint8Array(header.length + 64 * recSize);
  for (let i = 0; i < header.length; i += 1) buf[i] = header.charCodeAt(i);

  const writeAscii = (rec, off, str, len) => {
    const s = str.padEnd(len, ' ').slice(0, len);
    for (let i = 0; i < len; i += 1) rec[off + i] = s.charCodeAt(i);
  };

  for (let i = 0; i < 64; i += 1) {
    const rec = buf.subarray(header.length + i * recSize, header.length + (i + 1) * recSize);
    const title = names[i] || `Patch ${i + 1}`;
    writeAscii(rec, 0, title, 18);
    rec[20 + 13] = 55;   // UP1 tvfCutoff
    rec[276 + 10] = 3;   // UCommon structure
    writeAscii(rec, 276, 'UpperTone', 10);
    writeAscii(rec, 340, 'LowerTone', 10);
    writeAscii(rec, 404, title, 18);
    rec[404 + 30] = 9;   // reverbType
  }
  return buf;
}

describe('Roland D-50 KoaBankFile00003 (.bin) codec', () => {
  it('validates KoaBankFile00003 header and reorders 468-byte records into 448-byte D-50 patches', () => {
    expect(isD50KoaBin(new Uint8Array(32))).toBe(false);
    const bin = makeD50KoaBin(['Fantasia', 'Brass Tacks']);
    expect(isD50KoaBin(bin)).toBe(true);

    const raw448 = convertD50KoaBinToRaw448Bank(bin);
    expect(raw448.length).toBe(64 * 448);

    const patches = parseD50BankBuffer(bin);
    expect(patches).toHaveLength(64);
    expect(patches[0].name).toBe('Fantasia');
    expect(patches[1].name).toBe('Brass Tacks');
    expect(patches[0].params['u.p1.tvfCutoff']).toBe(55);
    expect(patches[0].params['u.structure']).toBe(3);
    expect(patches[0].params.reverbType).toBe(9);
  });

  it('createD50Bridge().importSyxBuffer loads a D-50 .bin bank buffer directly', async () => {
    const bin = makeD50KoaBin(['Fantasia', 'Metal Harp']);
    const bridge = createD50Bridge({ autoStart: false, customRpc: async () => ({ ok: true }) });
    const patches = await bridge.importSyxBuffer(bin);
    expect(patches).toHaveLength(64);
    expect(bridge.getPresetName()).toBe('Fantasia');
    expect(bridge.getBankPatches()).toHaveLength(64);
    bridge.destroy();
  });
});
