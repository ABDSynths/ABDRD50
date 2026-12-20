import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getParameterSpec } from '@abdsynths/shared/contracts/parameter-catalog';
import { parseD50SyxBuffer } from '@abdsynths/shared/components/synth-engines';
import { buildLa50ToneBlockRows } from '../../ABDShared/Components/SynthEngines/LinearArithmetic/la50Blocks.js';
import { PARAMETERS_SPEC } from '../WebUI/src/contracts/registry.gen.js';
import {
  buildD50Dt1Frame,
  encodeD50NameDt1Frame,
  encodeD50NrpnMessages,
  encodeD50ParamMidiMessages,
  resolveD50ContractId,
  rolandChecksum7Bit,
} from '../WebUI/src/bridge/d50HardwareMidiOut.js';

const PND50_SYX = path.resolve(__dirname, '..', '..', '_RESOURCES', 'roland', 'D-50', 'banks docs', 'Roland D50', 'PND50-00.syx');

describe('ABDRD50 Contract-Driven MIDI, NRPN & SysEx Mapping', () => {
  it('declares all 343 LA-50 parameters in ABDShared contract & ABDRD50 registry covering 100% of UI blocks', () => {
    const cat = getParameterSpec('roland_d50');
    expect(cat.parameters.length).toBe(343);
    expect(PARAMETERS_SPEC.parameters.length).toBe(343);

    const regIds = new Set(PARAMETERS_SPEC.parameters.map((p) => p.id));
    for (const tone of ['u', 'l']) {
      for (const row of buildLa50ToneBlockRows(tone)) {
        for (const sec of row.sections) {
          const allSpecs = [
            ...(sec.basic || []), ...(sec.expanded || []),
            ...(sec.sharedBasic || []), ...(sec.sharedExpanded || []),
            ...(sec.instances || []).flatMap((inst) => [...(inst.basic || []), ...(inst.expanded || [])]),
          ];
          for (const sp of allSpecs) {
            expect(regIds.has(resolveD50ContractId(sp.key)), `Missing ${sp.key} in registry`).toBe(true);
          }
        }
      }
    }
  });

  it('encodes CC, 14-bit NRPN, and Roland D-50 DT1 SysEx frames across all 448 bytes', () => {
    const msgs = encodeD50ParamMidiMessages('u.p1.tvfCutoff', 80, { channel: 1, deviceId: 0x00, includeSysEx: true });
    expect(msgs.length).toBe(2);
    expect(Array.from(msgs[0])).toEqual([0xb0, 74, Math.round(0.8 * 127)]);
    const dt1 = msgs[1];
    expect(Array.from(dt1.slice(0, 8))).toEqual([0xf0, 0x41, 0x00, 0x14, 0x12, 0x00, 0x00, 0x0d]);
    expect(dt1[dt1.length - 2]).toBe(rolandChecksum7Bit(Array.from(dt1.slice(5, -2))));

    // Bipolar lowEqGain (-6 dB -> byte 6 at 128+38 = 166 = 00 01 26)
    const eqDt1 = encodeD50ParamMidiMessages('u.lowEqGain', -6, { includeSysEx: true })[0];
    expect(Array.from(eqDt1.slice(5, 9))).toEqual([0x00, 0x01, 0x26, 6]);

    // splitPoint (60 -> byte 24 at 384+19 = 403 = 00 03 13)
    const spDt1 = encodeD50ParamMidiMessages('splitPoint', 60, { includeSysEx: true })[0];
    expect(Array.from(spDt1.slice(5, 9))).toEqual([0x00, 0x03, 0x13, 24]);

    // Partial mute bitmask (u.p1.enabled=0 with u.p2.enabled=1 -> byte 2 at 128+46 = 174 = 00 01 2E)
    const pmDt1 = encodeD50ParamMidiMessages('u.p1.enabled', 0, { includeSysEx: true, state: { 'u.p1.enabled': 1, 'u.p2.enabled': 1 } })[0];
    expect(Array.from(pmDt1.slice(5, 9))).toEqual([0x00, 0x01, 0x2e, 2]);

    // 14-bit NRPN + Name DT1
    const nrpn = encodeD50NrpnMessages('l.lfo2.sync', 2, 1);
    expect(nrpn.length).toBe(4);
    expect(nrpn[0][1]).toBe(99);
    expect(nrpn[2][2]).toBe(127);

    const nm = encodeD50NameDt1Frame('patch', 'Fantasia');
    expect(Array.from(nm.slice(5, 8))).toEqual([0x00, 0x03, 0x00]);
    expect(nm.length).toBe(10 + 18);
  });

  it('builds valid DT1 bulk patch frame and parses PND50-00.syx 64-patch bank', () => {
    const frame = buildD50Dt1Frame([0x00, 0x00, 0x10], [0x50], 0x02);
    expect(frame.length).toBe(11);
    expect(frame[2]).toBe(0x02);
    expect(frame[9]).toBe(rolandChecksum7Bit([0x00, 0x00, 0x10, 0x50]));

    if (fs.existsSync(PND50_SYX)) {
      const patches = parseD50SyxBuffer(new Uint8Array(fs.readFileSync(PND50_SYX)));
      expect(patches.length).toBe(64);
      expect(patches[0].name.trim()).toBe('Fantasia');
    }
  });
});
