#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPEC_OUT = path.join(ROOT, 'ABDShared', 'Contracts', 'roland_d50_parameter_spec.json');
const SCHEMA_OUT = path.join(ROOT, 'ABDRD50', 'Source', 'State', 'parameters_schema.json');

const PROFILES = ['D-50/550', 'CM-32L', 'MT-32 Old', 'MT-32 1.07', 'CM-32LN', 'RA-50', 'D-110', 'D-10/20', 'GR-50'];
const KM_FULL = ['Whole', 'Dual', 'Split', 'Separate', 'Whole-S', 'Dual-S', 'Split-US', 'Split-LS', 'Separate-S'];
const LFO_WAVES = ['Tri', 'Saw', 'Square', 'Random'];
const LFO_SYNC = ['Off', 'Key', 'All'];
const LFO_SRC = ['L1+', 'L1-', 'L2+', 'L2-', 'L3+', 'L3-'];
const OUT_MODES = ['Mode 1', 'Mode 2', 'Mode 3', 'Mode 4'];
const CHASE_MODES = ['U-L', 'U-L-L', 'U-L-U'];
const PORTA_MODES = ['Upper', 'Lower', 'U+L'];

const specParams = [];
const schemaParams = [];

function addParam(cfg) {
  const idx = specParams.length;
  const nrpnMsb = (idx >> 7) & 0x7f;
  const nrpnLsb = idx & 0x7f;
  const cc = cfg.cc ?? null;
  const bp = cfg.byteOffset !== undefined ? {
    byteOffset: cfg.byteOffset,
    byteSize: 1,
    encoding: cfg.encoding || 'Unsigned',
    ...(cfg.bitShift !== undefined ? { bitShift: cfg.bitShift, bitMask: 1 } : {}),
  } : undefined;
  const sMin = cfg.specMin ?? cfg.min;
  const sMax = cfg.specMax ?? cfg.max;
  const sDef = cfg.specDefault ?? cfg.default;
  const wire = cc !== null ? 'CC' : (bp ? 'SysEx' : 'Nrpn');

  specParams.push({
    id: cfg.id,
    name: cfg.name,
    group: cfg.group,
    scope: cfg.scope || 'global',
    ...(cfg.role ? { semanticRole: cfg.role } : {}),
    type: cfg.type,
    min: sMin,
    max: sMax,
    default: sDef,
    domainMin: cfg.domainMin ?? cfg.min,
    domainMax: cfg.domainMax ?? cfg.max,
    unit: cfg.unit || 'normalized',
    curve: cfg.curve || 'Linear',
    wire,
    wireCodec: cfg.wireCodec || (cfg.type === 'choice' ? 'Enum' : 'Value'),
    ...(cfg.wireZeroCenter !== undefined ? { wireZeroCenter: cfg.wireZeroCenter } : {}),
    ...(cc !== null ? { cc } : {}),
    nrpnMsb,
    nrpnLsb,
    sysex: cfg.sysex !== false,
    ...(cfg.choices ? { choices: cfg.choices } : {}),
    ...(bp ? { binaryPacking: bp } : {}),
  });

  schemaParams.push({
    id: cfg.id,
    name: cfg.name,
    group: cfg.group,
    type: cfg.type,
    min: cfg.min,
    max: cfg.max,
    default: cfg.default,
    ...(cc !== null ? { cc } : {}),
    ...(cfg.choices ? { choices: cfg.choices } : {}),
    curve: cfg.curve || 'Linear',
    wire: wire === 'Nrpn' ? 'None' : wire,
    wireCodec: cfg.wireCodec || (cfg.type === 'choice' ? 'Enum' : 'Value'),
    ...(cfg.sysex === false ? { sysex: false } : {}),
  });
}

// A. Patch Common (19)
addParam({ id: 'modelProfile', name: 'LA32 Hardware Profile', group: 'Master', type: 'choice', min: 0, max: 8, default: 0, unit: 'enum', choices: PROFILES, sysex: false, role: 'VoicePolyMode' });
addParam({ id: 'keyMode', name: 'Key Mode', group: 'Voice', type: 'choice', min: 0, max: 2, default: 0, unit: 'enum', choices: ['Whole', 'Dual', 'Split'], byteOffset: 402, role: 'VoicePolyMode' });
addParam({ id: 'keyModeRaw', name: 'Key Mode Extended', group: 'Voice', type: 'choice', min: 0, max: 8, default: 0, unit: 'enum', choices: KM_FULL, byteOffset: 402 });
addParam({ id: 'splitPoint', name: 'Split Point', group: 'Voice', type: 'integer', min: 36, max: 96, default: 60, specMin: 0, specMax: 60, specDefault: 24, domainMin: 36, domainMax: 96, unit: 'midi_note', byteOffset: 403, role: 'KeyboardSplitPoint' });
addParam({ id: 'portaMode', name: 'Portamento Mode', group: 'Pitch', type: 'choice', min: 0, max: 2, default: 2, unit: 'enum', choices: PORTA_MODES, byteOffset: 404 });
addParam({ id: 'holdMode', name: 'Hold Mode', group: 'Voice', type: 'choice', min: 0, max: 2, default: 2, unit: 'enum', choices: PORTA_MODES, byteOffset: 405 });
addParam({ id: 'bendRange', name: 'Pitch Bend Range', group: 'Pitch', type: 'integer', min: 0, max: 12, default: 2, unit: 'st', byteOffset: 410, role: 'PitchBendRange' });
addParam({ id: 'afterBend', name: 'Aftertouch Bend', group: 'Pitch', type: 'bipolar', min: -12, max: 12, default: 0, specMin: 0, specMax: 24, specDefault: 12, wireZeroCenter: 12, domainMin: -12, domainMax: 12, unit: 'st', byteOffset: 411 });
addParam({ id: 'portaTime', name: 'Portamento Time', group: 'Pitch', type: 'continuous', min: 0, max: 100, default: 0, unit: '%', cc: 5, byteOffset: 412, role: 'PortamentoGlideTime' });
addParam({ id: 'outputMode', name: 'Output Mode', group: 'Effects', type: 'choice', min: 0, max: 3, default: 0, unit: 'enum', choices: OUT_MODES, byteOffset: 413, role: 'OutputRouting' });
addParam({ id: 'reverbType', name: 'Boss Reverb Type', group: 'Effects', type: 'integer', min: 0, max: 31, default: 2, unit: 'enum', byteOffset: 414, role: 'ReverbType' });
addParam({ id: 'reverbBalance', name: 'Reverb Balance', group: 'Effects', type: 'continuous', min: 0, max: 100, default: 35, unit: '%', cc: 91, byteOffset: 415, role: 'PartReverbSend' });
addParam({ id: 'totalVolume', name: 'Patch Volume', group: 'Master', type: 'continuous', min: 0, max: 100, default: 90, unit: '%', cc: 7, byteOffset: 416, role: 'MasterVolume' });
addParam({ id: 'upperBalance', name: 'Upper / Lower Balance', group: 'PartMixer', type: 'continuous', min: 0, max: 100, default: 50, unit: '%', byteOffset: 417, role: 'VectorJoystickX' });
addParam({ id: 'chaseSwitch', name: 'Chase Play Switch', group: 'Voice', type: 'boolean', min: 0, max: 1, default: 0, unit: 'enum', sysex: false });
addParam({ id: 'chaseMode', name: 'Chase Play Mode', group: 'Voice', type: 'choice', min: 0, max: 2, default: 0, unit: 'enum', choices: CHASE_MODES, byteOffset: 418 });
addParam({ id: 'chaseLevel', name: 'Chase Play Level', group: 'Voice', type: 'continuous', min: 0, max: 100, default: 50, unit: '%', byteOffset: 419 });
addParam({ id: 'chaseTime', name: 'Chase Play Time', group: 'Voice', type: 'continuous', min: 0, max: 100, default: 35, unit: '%', byteOffset: 420 });
addParam({ id: 'portaSwitch', name: 'Portamento Switch', group: 'Pitch', type: 'boolean', min: 0, max: 1, default: 0, unit: 'enum', cc: 65, byteOffset: 425 });

// B. Tone Common (2 x 31 = 62)
for (const [t, tn, cBase, ksOff, mfOff] of [['u', 'Upper', 128, 406, 408], ['l', 'Lower', 320, 407, 409]]) {
  const isU = t === 'u';
  addParam({ id: `${t}_structure`, name: `${tn} Structure`, group: 'Oscillators', scope: 'part', type: 'integer', min: 0, max: 12, default: 0, unit: 'enum', byteOffset: cBase + 10 });
  addParam({ id: `${t}_pitchEnv_veloMode`, name: `${tn} Pitch Env Velo`, group: 'Envelopes', scope: 'part', type: 'choice', min: 0, max: 3, default: 0, unit: 'enum', choices: ['Off', 'V1', 'V2', 'V3'], byteOffset: cBase + 11 });
  addParam({ id: `${t}_pitchEnv_timeKf`, name: `${tn} Pitch Env Time KF`, group: 'Envelopes', scope: 'part', type: 'integer', min: 0, max: 4, default: 0, byteOffset: cBase + 12 });
  [0, 10, 10, 10].forEach((def, i) => addParam({ id: `${t}_pitchEnv_t${i}`, name: `${tn} Pitch Env T${i + 1}`, group: 'Envelopes', scope: 'part', type: 'continuous', min: 0, max: 100, default: def, byteOffset: cBase + 13 + i }));
  [0, 1, 2, 3, 4].forEach((i) => addParam({ id: `${t}_pitchEnv_l${i}`, name: `${tn} Pitch Env L${i}`, group: 'Envelopes', scope: 'part', type: 'continuous', min: 0, max: 100, default: 50, wireZeroCenter: 50, domainMin: -50, domainMax: 50, byteOffset: cBase + 17 + i }));
  addParam({ id: `${t}_pmodLfoDepth`, name: `${tn} Pitch Mod LFO Depth`, group: 'LFO', scope: 'part', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: cBase + 22 });
  addParam({ id: `${t}_pmodLever`, name: `${tn} Pitch Mod Lever`, group: 'LFO', scope: 'part', type: 'continuous', min: 0, max: 100, default: 15, byteOffset: cBase + 23 });
  addParam({ id: `${t}_pmodAftertouch`, name: `${tn} Pitch Mod Aftertouch`, group: 'LFO', scope: 'part', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: cBase + 24 });
  for (let l = 0; l < 3; l++) {
    const lb = cBase + 25 + l * 4;
    addParam({ id: `${t}_lfo${l}_wave`, name: `${tn} LFO${l + 1} Wave`, group: 'LFO', scope: 'part', type: 'choice', min: 0, max: 3, default: 0, unit: 'enum', choices: LFO_WAVES, byteOffset: lb });
    addParam({ id: `${t}_lfo${l}_rate`, name: `${tn} LFO${l + 1} Rate`, group: 'LFO', scope: 'part', type: 'continuous', min: 0, max: 100, default: 50, byteOffset: lb + 1 });
    addParam({ id: `${t}_lfo${l}_delay`, name: `${tn} LFO${l + 1} Delay`, group: 'LFO', scope: 'part', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: lb + 2 });
    addParam({ id: `${t}_lfo${l}_sync`, name: `${tn} LFO${l + 1} Sync`, group: 'LFO', scope: 'part', type: 'choice', min: 0, max: 2, default: 1, unit: 'enum', choices: LFO_SYNC, byteOffset: lb + 3 });
  }
  addParam({ id: `${t}_lowEqFreq`, name: `${tn} Low EQ Freq`, group: 'Effects', scope: 'part', type: 'integer', min: 0, max: 15, default: 4, unit: 'Hz', byteOffset: cBase + 37 });
  addParam({ id: `${t}_lowEqGain`, name: `${tn} Low EQ Gain`, group: 'Effects', scope: 'part', type: 'bipolar', min: -12, max: 12, default: 0, specMin: 0, specMax: 24, specDefault: 12, wireZeroCenter: 12, domainMin: -12, domainMax: 12, unit: 'dB', byteOffset: cBase + 38, role: isU ? 'EqLowGain' : undefined });
  addParam({ id: `${t}_highEqFreq`, name: `${tn} High EQ Freq`, group: 'Effects', scope: 'part', type: 'integer', min: 0, max: 21, default: 12, unit: 'Hz', byteOffset: cBase + 39 });
  addParam({ id: `${t}_highEqQ`, name: `${tn} High EQ Q`, group: 'Effects', scope: 'part', type: 'integer', min: 0, max: 8, default: 2, byteOffset: cBase + 40 });
  addParam({ id: `${t}_highEqGain`, name: `${tn} High EQ Gain`, group: 'Effects', scope: 'part', type: 'bipolar', min: -12, max: 12, default: 0, specMin: 0, specMax: 24, specDefault: 12, wireZeroCenter: 12, domainMin: -12, domainMax: 12, unit: 'dB', byteOffset: cBase + 41, role: isU ? 'EqHighGain' : undefined });
  addParam({ id: `${t}_chorusType`, name: `${tn} Chorus Type`, group: 'Effects', scope: 'part', type: 'integer', min: 0, max: 7, default: 0, unit: 'enum', byteOffset: cBase + 42, role: isU ? 'ChorusMode' : undefined });
  addParam({ id: `${t}_chorusRate`, name: `${tn} Chorus Rate`, group: 'Effects', scope: 'part', type: 'continuous', min: 0, max: 100, default: 30, byteOffset: cBase + 43, role: isU ? 'ChorusRate' : undefined });
  addParam({ id: `${t}_chorusDepth`, name: `${tn} Chorus Depth`, group: 'Effects', scope: 'part', type: 'continuous', min: 0, max: 100, default: 40, byteOffset: cBase + 44, role: isU ? 'ChorusDepth' : undefined });
  addParam({ id: `${t}_chorusBalance`, name: `${tn} Chorus Balance`, group: 'Effects', scope: 'part', type: 'continuous', min: 0, max: 100, default: 0, unit: '%', cc: isU ? 93 : null, byteOffset: cBase + 45, role: isU ? 'ChorusMix' : undefined });
  addParam({ id: `${t}_partialMute`, name: `${tn} Partial Mute Mask`, group: 'Voice', scope: 'part', type: 'integer', min: 0, max: 3, default: 3, unit: 'enum', wireCodec: 'Bitfield', byteOffset: cBase + 46 });
  addParam({ id: `${t}_balance`, name: `${tn} P1/P2 Balance`, group: 'PartMixer', scope: 'part', type: 'continuous', min: 0, max: 100, default: 50, unit: '%', cc: isU ? 8 : null, byteOffset: cBase + 47, role: isU ? 'VectorJoystickY' : 'PartBalance' });
  addParam({ id: `${t}_keyShift`, name: `${tn} Key Shift`, group: 'Pitch', scope: 'part', type: 'bipolar', min: -24, max: 24, default: 0, specMin: 0, specMax: 48, specDefault: 24, wireZeroCenter: 24, domainMin: -24, domainMax: 24, unit: 'st', byteOffset: ksOff });
  addParam({ id: `${t}_masterFine`, name: `${tn} Master Fine`, group: 'Pitch', scope: 'part', type: 'continuous', min: 0, max: 100, default: 50, wireZeroCenter: 50, domainMin: -50, domainMax: 50, unit: 'cents', byteOffset: mfOff });
}

// C. 4 Partials (4 x 59 = 236)
for (const [t, tn, cBase, p1Base, p2Base] of [['u', 'Upper', 128, 0, 64], ['l', 'Lower', 320, 192, 256]]) {
  for (const [p, pn, pb, bit] of [['p1', 'P1', p1Base, 0], ['p2', 'P2', p2Base, 1]]) {
    const pre = `${t}_${p}`, lbl = `${tn} ${pn}`, isUP1 = t === 'u' && p === 'p1';
    addParam({ id: `${pre}_enabled`, name: `${lbl} Active`, group: 'Voice', scope: 'zone', type: 'boolean', min: 0, max: 1, default: 1, unit: 'enum', wireCodec: 'Bitfield', encoding: 'Bit', bitShift: bit, byteOffset: cBase + 46 });
    // WG (13)
    addParam({ id: `${pre}_coarse`, name: `${lbl} Coarse`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 96, default: 36, unit: 'st', byteOffset: pb + 0 });
    addParam({ id: `${pre}_fine`, name: `${lbl} Fine`, group: 'Oscillators', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 50, wireZeroCenter: 50, domainMin: -50, domainMax: 50, unit: 'cents', byteOffset: pb + 1 });
    addParam({ id: `${pre}_keyfollow`, name: `${lbl} Keyfollow`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 16, default: 11, byteOffset: pb + 2 });
    addParam({ id: `${pre}_wgLfoMode`, name: `${lbl} WG LFO Mode`, group: 'Oscillators', scope: 'zone', type: 'choice', min: 0, max: 3, default: 0, unit: 'enum', choices: ['Off', '+', '-', 'A&L'], byteOffset: pb + 3 });
    addParam({ id: `${pre}_wgPenvMode`, name: `${lbl} WG P-Env Mode`, group: 'Oscillators', scope: 'zone', type: 'choice', min: 0, max: 2, default: 0, unit: 'enum', choices: ['Off', '+', '-'], byteOffset: pb + 4 });
    addParam({ id: `${pre}_wgBendMode`, name: `${lbl} WG Bend Mode`, group: 'Oscillators', scope: 'zone', type: 'choice', min: 0, max: 2, default: 1, unit: 'enum', choices: ['Off', 'KF', 'Norm'], byteOffset: pb + 5 });
    addParam({ id: `${pre}_waveform`, name: `${lbl} Waveform`, group: 'Oscillators', scope: 'zone', type: 'choice', min: 0, max: 1, default: 1, unit: 'enum', choices: ['Square', 'Saw'], byteOffset: pb + 6 });
    addParam({ id: `${pre}_pcmWave`, name: `${lbl} PCM Wave`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 255, default: 0, unit: 'enum', byteOffset: pb + 7 });
    addParam({ id: `${pre}_pulseWidth`, name: `${lbl} Pulse Width`, group: 'Oscillators', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 50, unit: '%', byteOffset: pb + 8 });
    addParam({ id: `${pre}_pwVelocity`, name: `${lbl} PW Velocity`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 14, default: 7, wireZeroCenter: 7, domainMin: -7, domainMax: 7, byteOffset: pb + 9 });
    addParam({ id: `${pre}_pwLfoSelect`, name: `${lbl} PW LFO Select`, group: 'Oscillators', scope: 'zone', type: 'choice', min: 0, max: 5, default: 0, unit: 'enum', choices: LFO_SRC, byteOffset: pb + 10 });
    addParam({ id: `${pre}_pwLfoDepth`, name: `${lbl} PW LFO Depth`, group: 'Oscillators', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: pb + 11 });
    addParam({ id: `${pre}_pwAftertouch`, name: `${lbl} PW Aftertouch`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 14, default: 7, wireZeroCenter: 7, domainMin: -7, domainMax: 7, byteOffset: pb + 12 });
    // TVF (22)
    addParam({ id: `${pre}_tvfCutoff`, name: `${lbl} TVF Cutoff`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 65, cc: isUP1 ? 74 : null, byteOffset: pb + 13, role: isUP1 ? 'FilterCutoff' : undefined });
    addParam({ id: `${pre}_tvfResonance`, name: `${lbl} TVF Resonance`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 30, default: 5, cc: isUP1 ? 71 : null, byteOffset: pb + 14, role: isUP1 ? 'FilterResonance' : undefined });
    addParam({ id: `${pre}_tvfKeyfollow`, name: `${lbl} TVF Keyfollow`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 16, default: 3, byteOffset: pb + 15 });
    addParam({ id: `${pre}_tvfBiasPoint`, name: `${lbl} TVF Bias Point`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 127, default: 27, byteOffset: pb + 16 });
    addParam({ id: `${pre}_tvfBiasLevel`, name: `${lbl} TVF Bias Level`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 14, default: 7, wireZeroCenter: 7, domainMin: -7, domainMax: 7, byteOffset: pb + 17 });
    addParam({ id: `${pre}_tvfEnvDepth`, name: `${lbl} TVF Env Depth`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 40, byteOffset: pb + 18 });
    addParam({ id: `${pre}_tvfEnvVelo`, name: `${lbl} TVF Env Velocity`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 40, byteOffset: pb + 19 });
    addParam({ id: `${pre}_tvfEnvDepthKf`, name: `${lbl} TVF Env Depth KF`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 4, default: 0, byteOffset: pb + 20 });
    addParam({ id: `${pre}_tvfEnv_timeKf`, name: `${lbl} TVF Env Time KF`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 4, default: 0, byteOffset: pb + 21 });
    [0, 50, 50, 50, 40].forEach((def, i) => addParam({ id: `${pre}_tvfEnv_t${i}`, name: `${lbl} TVF Env T${i + 1}`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: def, byteOffset: pb + 22 + i }));
    [100, 80, 70, 65].forEach((def, i) => addParam({ id: `${pre}_tvfEnv_l${i}`, name: `${lbl} TVF Env L${i + 1}`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: def, byteOffset: pb + 27 + i }));
    addParam({ id: `${pre}_tvfEnv_end`, name: `${lbl} TVF Env End`, group: 'Filter', scope: 'zone', type: 'boolean', min: 0, max: 1, default: 0, unit: 'enum', byteOffset: pb + 31 });
    addParam({ id: `${pre}_tvfLfoSelect`, name: `${lbl} TVF LFO Select`, group: 'Filter', scope: 'zone', type: 'choice', min: 0, max: 5, default: 0, unit: 'enum', choices: LFO_SRC, byteOffset: pb + 32 });
    addParam({ id: `${pre}_tvfLfoDepth`, name: `${lbl} TVF LFO Depth`, group: 'Filter', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: pb + 33 });
    addParam({ id: `${pre}_tvfAftertouch`, name: `${lbl} TVF Aftertouch`, group: 'Filter', scope: 'zone', type: 'integer', min: 0, max: 14, default: 7, wireZeroCenter: 7, domainMin: -7, domainMax: 7, byteOffset: pb + 34 });
    // TVA (19 + 6 MT-32/LA32)
    addParam({ id: `${pre}_tvaLevel`, name: `${lbl} TVA Level`, group: 'Envelopes', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 90, byteOffset: pb + 35 });
    addParam({ id: `${pre}_tvaVeloRange`, name: `${lbl} TVA Velo Range`, group: 'Envelopes', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 75, wireZeroCenter: 50, domainMin: -50, domainMax: 50, byteOffset: pb + 36 });
    addParam({ id: `${pre}_tvaBiasPoint1`, name: `${lbl} TVA Bias Point 1`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 127, default: 27, byteOffset: pb + 37 });
    addParam({ id: `${pre}_tvaBiasLevel1`, name: `${lbl} TVA Bias Level 1`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 12, default: 12, domainMin: -12, domainMax: 0, byteOffset: pb + 38 });
    [0, 50, 50, 50, 40].forEach((def, i) => addParam({ id: `${pre}_tvaEnv_t${i}`, name: `${lbl} TVA Env T${i + 1}`, group: 'Envelopes', scope: 'zone', type: 'continuous', min: 0, max: 100, default: def, cc: isUP1 && i === 0 ? 73 : (isUP1 && i === 4 ? 72 : null), byteOffset: pb + 39 + i, role: isUP1 && i === 0 ? 'AmpEnvAttack' : (isUP1 && i === 4 ? 'AmpEnvRelease' : undefined) }));
    [100, 80, 70, 65].forEach((def, i) => addParam({ id: `${pre}_tvaEnv_l${i}`, name: `${lbl} TVA Env L${i + 1}`, group: 'Envelopes', scope: 'zone', type: 'continuous', min: 0, max: 100, default: def, byteOffset: pb + 44 + i }));
    addParam({ id: `${pre}_tvaEnv_end`, name: `${lbl} TVA Env End`, group: 'Envelopes', scope: 'zone', type: 'boolean', min: 0, max: 1, default: 0, unit: 'enum', byteOffset: pb + 48 });
    addParam({ id: `${pre}_tvaEnv_velKf`, name: `${lbl} TVA Env Velo KF`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 4, default: 0, byteOffset: pb + 49 });
    addParam({ id: `${pre}_tvaEnv_timeKf`, name: `${lbl} TVA Env Time KF`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 4, default: 0, byteOffset: pb + 50 });
    addParam({ id: `${pre}_tvaLfoSelect`, name: `${lbl} TVA LFO Select`, group: 'Envelopes', scope: 'zone', type: 'choice', min: 0, max: 5, default: 0, unit: 'enum', choices: LFO_SRC, byteOffset: pb + 51 });
    addParam({ id: `${pre}_tvaLfoDepth`, name: `${lbl} TVA LFO Depth`, group: 'Envelopes', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, byteOffset: pb + 52 });
    addParam({ id: `${pre}_tvaAftertouch`, name: `${lbl} TVA Aftertouch`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 14, default: 7, wireZeroCenter: 7, domainMin: -7, domainMax: 7, byteOffset: pb + 53 });
    addParam({ id: `${pre}_tvaBiasPoint2`, name: `${lbl} TVA Bias Point 2`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 127, default: 27, sysex: false });
    addParam({ id: `${pre}_tvaBiasLevel2`, name: `${lbl} TVA Bias Level 2`, group: 'Envelopes', scope: 'zone', type: 'integer', min: 0, max: 12, default: 12, domainMin: -12, domainMax: 0, sysex: false });
    addParam({ id: `${pre}_mt32PenvDepth`, name: `${lbl} MT-32 P-Env Depth`, group: 'Oscillators', scope: 'zone', type: 'integer', min: 0, max: 10, default: 0, sysex: false });
    addParam({ id: `${pre}_mt32LfoRate`, name: `${lbl} MT-32 LFO Rate`, group: 'LFO', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, sysex: false });
    addParam({ id: `${pre}_mt32LfoDepth`, name: `${lbl} MT-32 LFO Depth`, group: 'LFO', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, sysex: false });
    addParam({ id: `${pre}_mt32LfoModSens`, name: `${lbl} MT-32 LFO Mod Sens`, group: 'LFO', scope: 'zone', type: 'continuous', min: 0, max: 100, default: 0, sysex: false });
  }
}

const fullSpec = {
  $schema: './parameter_dictionary.schema.json',
  schemaVersion: '2.0.0',
  id: 'roland_d50',
  displayName: 'Roland D-50 / D-550 Linear Arithmetic Parameter Spec',
  topology: 'multi_part',
  totalParameters: specParams.length,
  engineId: 'la50_synth',
  parts: [
    { id: 'patch', name: 'Patch Common', scope: 'global', cardinality: 1 },
    { id: 'tone', name: 'Upper / Lower Tone', scope: 'part', cardinality: 2, idPrefix: 'u_' },
    { id: 'partial', name: 'WG / TVF / TVA Partial', scope: 'zone', cardinality: 4 },
  ],
  parameters: specParams,
  performanceDeck: {
    macros: [
      { paramId: 'u_p1_tvfCutoff', label: 'CUTOFF' },
      { paramId: 'u_p1_tvfResonance', label: 'RESO' },
      { paramId: 'u_p1_tvaEnv_t0', label: 'ATTACK' },
      { paramId: 'u_p1_tvaEnv_t4', label: 'RELEASE' },
      { paramId: 'upperBalance', label: 'U/L BAL' },
      { paramId: 'u_balance', label: 'P1/P2 BAL' },
      { paramId: 'u_chorusBalance', label: 'CHORUS' },
      { paramId: 'reverbBalance', label: 'REVERB' },
    ],
    xyPad: { x: 'upperBalance', y: 'u_balance', labels: ['PART 1', 'UPPER', 'PART 2', 'LOWER'] },
  },
};

fs.writeFileSync(SPEC_OUT, `${JSON.stringify(fullSpec, null, 2)}\n`, 'utf8');
fs.writeFileSync(SCHEMA_OUT, `${JSON.stringify({ synth: 'ABDRD50', version: '1.0.0', totalParameters: schemaParams.length, parameters: schemaParams }, null, 2)}\n`, 'utf8');
console.log(`Generated ${specParams.length} parameters -> roland_d50_parameter_spec.json & parameters_schema.json`);
