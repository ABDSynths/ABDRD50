#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI_DRY = path.join(ROOT, 'ABDAudioLab', 'build-dry', 'Release', 'ABDAudioLab_Cli_Dry.exe');
const CLI_STD = path.join(ROOT, 'ABDAudioLab', 'build', 'ABDAudioLab_Cli_artefacts', 'Release', 'ABDAudioLab_Cli.exe');
const CLI = fs.existsSync(CLI_DRY) ? CLI_DRY : CLI_STD;
const CONTRACT = path.join(ROOT, 'ABDShared', 'Contracts', 'roland_d50.json');
const CAND_VST3 = path.join(ROOT, 'ABDRD50', 'build-dry', 'Release', 'ABDRD50.vst3');
const DEFAULT_BANK = path.join(ROOT, '_RESOURCES', 'roland', 'D-50', 'banks docs', 'Roland D50', 'PND50-00.syx');
const FALLBACK_BANK = path.join(ROOT, 'ABDRD50', 'Tests', 'fixtures', 'Roland_D50.abdbank');

const ISOLATE_MASKS = {
  full: '',
  dry: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0',
  upper_only: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0',
  lower_only: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,u_partialMute=0',
  wg_va: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0,u_partialMute=1,u_structure=0,u_p1_tvfCutoff=100,u_p1_tvfResonance=0,u_p1_tvfEnvDepth=0',
  wg_pcm: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0,u_partialMute=1,u_structure=5,u_p1_tvfCutoff=100,u_p1_tvfResonance=0,u_p1_tvfEnvDepth=0',
  tvf_sweep: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0,u_partialMute=1',
  tva_env: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0',
  pitch_env: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0,u_partialMute=1,u_p1_wgLfoMode=0,u_p1_wgPenvMode=1',
  ring_mod: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0,l_partialMute=0,u_partialMute=3,u_structure=1',
  chorus: 'reverbBalance=0,l_partialMute=0',
  reverb: 'u_chorusBalance=0,l_chorusBalance=0',
  eq: 'reverbBalance=0,u_chorusBalance=0,l_chorusBalance=0',
};

function parseArgs(argv) {
  const bank = fs.existsSync(DEFAULT_BANK) ? DEFAULT_BANK : FALLBACK_BANK;
  const out = { presets: [0], isolate: ['full'], bank, refVst3: null, note: 60, vel: 100, dur: 2.2, noteOff: 1.2, outDir: path.join(ROOT, 'ABDRD50', 'build-dry', 'ab_audit') };
  for (let i = 0; i < argv.length; ++i) {
    const a = argv[i];
    if (a === '--presets' && argv[i + 1]) out.presets = argv[++i].split(',').map((s) => Number(s.trim())).filter(Number.isInteger);
    else if (a === '--isolate' && argv[i + 1]) out.isolate = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--bank' && argv[i + 1]) out.bank = path.resolve(argv[++i]);
    else if (a === '--ref-vst3' && argv[i + 1]) out.refVst3 = path.resolve(argv[++i]);
    else if (a === '--note' && argv[i + 1]) out.note = Number(argv[++i]) || 60;
    else if (a === '--dur' && argv[i + 1]) out.dur = Number(argv[++i]) || 2.2;
    else if (a === '--note-off' && argv[i + 1]) out.noteOff = Number(argv[++i]) || 1.2;
    else if (a === '--out-dir' && argv[i + 1]) out.outDir = path.resolve(argv[++i]);
  }
  return out;
}

function runCli(args) {
  const stdout = execFileSync(CLI, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const parsed = JSON.parse(stdout);
  return parsed?.hw || parsed;
}

const f2 = (v) => (Number.isFinite(Number(v)) ? Number(v).toFixed(2) : 'n/a');

function auditCase({ preset, mode, bank, note, vel, dur, noteOff, outDir }) {
  const tag = `p${String(preset).padStart(2, '0')}_${mode}`;
  const refWav = path.join(outDir, `${tag}_ref.wav`);
  const candWav = path.join(outDir, `${tag}_cand.wav`);
  const mask = ISOLATE_MASKS[mode] ?? '';
  const syxArgs = ['--contract', CONTRACT, '--sysex-bank', bank, '--sysex-index', String(preset), ...(mask ? ['--sysex-patch', mask] : [])];
  const renderCommon = ['--sr', '48000', '--midi-note', String(note), '--velocity', String(vel), '--note-off-sec', String(noteOff), '--dur-sec', String(dur), '--warmup-sec', '0.5', ...syxArgs, '--format', 'json'];

  runCli(['vst3', 'render', '--plugin', cfg.refVst3, '--out', refWav, ...renderCommon]);
  runCli(['vst3', 'render', '--plugin', CAND_VST3, '--out', candWav, ...renderCommon]);
  const cmp = runCli(['compare', '--ref', refWav, '--cand', candWav, '--align', '--normalize-gain', '--format', 'json']);
  const specEnv = runCli(['--mode', 'spectral_envelope', '--wav', candWav, '--ref-wav', refWav, '--hop-ms', '20', '--format', 'json']);
  const refPitch = runCli(['--mode', 'pitch', '--wav', refWav, '--midi-note', String(note), '--start-sec', '0.1', '--dur-sec', '0.8', '--format', 'json']);
  const candPitch = runCli(['--mode', 'pitch', '--wav', candWav, '--midi-note', String(note), '--start-sec', '0.1', '--dur-sec', '0.8', '--format', 'json']);
  const refEnv = runCli(['--mode', 'envelope', '--wav', refWav, '--note-on-sec', '0', '--note-off-sec', String(noteOff), '--format', 'json']);
  const candEnv = runCli(['--mode', 'envelope', '--wav', candWav, '--note-on-sec', '0', '--note-off-sec', String(noteOff), '--format', 'json']);

  const bands = cmp.spectral?.bands5Db || {};
  const refRms = cmp.refStereoMetrics?.rmsStereoDbfs ?? -120;
  const candRms = cmp.stereoMetrics?.rmsStereoDbfs ?? -120;
  return {
    tag, preset, mode,
    verdict: cmp.verdict, status: cmp.status, dominantIssue: cmp.dominantBandIssue || cmp.verdictReasonCode || '',
    esrDb: cmp.esrDb, lagSamples: cmp.alignment?.lagSamples ?? 0, gainScale: cmp.alignment?.gainScaleApplied ?? 1,
    refRmsDbfs: refRms, candRmsDbfs: candRms, rmsDeltaDb: candRms - refRms,
    bandsDb: { sub: bands.sub ?? null, low: bands.low ?? null, mid: bands.mid ?? null, high: bands.high ?? null, air: bands.air ?? null },
    spectralCorrelation: cmp.spectral?.spectralCorrelation ?? null,
    spectralCentroidDeltaHz: cmp.spectral?.spectralCentroidDeltaHz ?? null,
    spectralEnvelope: {
      refPeakCentroidHz: specEnv.refDiff?.refPeakCentroidHz ?? null,
      candPeakCentroidHz: specEnv.peakCentroidHz ?? null,
      sustainCentroidHz: specEnv.sustainCentroidHz ?? null,
      centroidBiasHz: specEnv.refDiff?.meanSignedCentroidBiasHz ?? cmp.spectral?.spectralCentroidDeltaHz ?? null,
    },
    pitch: {
      refCents: refPitch.centsFromNominal, candCents: candPitch.centsFromNominal,
      centsDelta: (candPitch.centsFromNominal ?? 0) - (refPitch.centsFromNominal ?? 0),
      refThdPct: refPitch.thdPercent, candThdPct: candPitch.thdPercent,
      refEvenOddDb: refPitch.evenToOddDb, candEvenOddDb: candPitch.evenToOddDb,
      refDutyPct: refPitch.dutyCyclePercent, candDutyPct: candPitch.dutyCyclePercent,
    },
    envelope: {
      refAttackMs: refEnv.attackMs, candAttackMs: candEnv.attackMs,
      refDecayMs: refEnv.decayMs, candDecayMs: candEnv.decayMs,
      refSustainDb: refEnv.sustainDb, candSustainDb: candEnv.sustainDb,
      refReleaseMs: refEnv.releaseMs, candReleaseMs: candEnv.releaseMs,
    },
    stereoCorrRef: cmp.refStereoMetrics?.stereoCorrelation ?? null,
    stereoCorrCand: cmp.stereoMetrics?.stereoCorrelation ?? null,
  };
}

const cfg = parseArgs(process.argv.slice(2));
if (!cfg.refVst3) {
  console.error('Falta --ref-vst3: el VST3 de referencia JUCE ya no está en el repo (ADR-010).');
  process.exit(1);
}
fs.mkdirSync(cfg.outDir, { recursive: true });
const rows = [];
for (const preset of cfg.presets) {
  for (const mode of cfg.isolate) {
    rows.push(auditCase({ preset, mode, bank: cfg.bank, note: cfg.note, vel: cfg.vel, dur: cfg.dur, noteOff: cfg.noteOff, outDir: cfg.outDir }));
  }
}

const mdLines = [
  `# ABDRD50 vs ${path.basename(cfg.refVst3)} — Spectral A/B Report (${path.basename(cfg.bank)})`,
  '',
  '| Case | SpecCorr | RMS ΔdB | Sub/Low/Mid/High/Air (dB) | Centroid Δ | Pitch Δ (ct) | Atk/Rel (ms) | StCorr (C vs R) | Issue |',
  '|---|---:|---:|---|---:|---:|---|---|---|',
  ...rows.map((r) => {
    const b = `${f2(r.bandsDb.sub)}/${f2(r.bandsDb.low)}/${f2(r.bandsDb.mid)}/${f2(r.bandsDb.high)}/${f2(r.bandsDb.air)}`;
    return `| ${r.tag} | ${Number(r.spectralCorrelation ?? 0).toFixed(4)} | ${f2(r.rmsDeltaDb)} | ${b} | ${f2(r.spectralEnvelope.centroidBiasHz)} Hz | ${f2(r.pitch.centsDelta)} | ${f2(r.envelope.candAttackMs)}/${f2(r.envelope.candReleaseMs)} vs ${f2(r.envelope.refAttackMs)}/${f2(r.envelope.refReleaseMs)} | ${f2(r.stereoCorrCand)} vs ${f2(r.stereoCorrRef)} | ${r.dominantIssue} |`;
  }),
];
fs.writeFileSync(path.join(cfg.outDir, 'ab_spectral_report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), bank: cfg.bank, rows }, null, 2), 'utf8');
fs.writeFileSync(path.join(cfg.outDir, 'ab_spectral_report.md'), `${mdLines.join('\n')}\n`, 'utf8');
console.log(mdLines.join('\n'));
