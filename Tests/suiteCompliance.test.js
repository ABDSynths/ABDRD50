import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runStandaloneSynthCertification } from '@abdsynths/shared/standalone-host/certification';
import manifest from '../synth.manifest.json';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { PARAMETERS_SPEC } from '../WebUI/src/contracts/registry.gen.js';

const ROOT = path.resolve(__dirname, '..');

runStandaloneSynthCertification({
  synthRoot: ROOT,
  manifest,
  createBridge: createD50Bridge,
  sampleParamKey: 'u.p1.tvfCutoff',
  sampleParamValue: 64,
  expectedMinParams: 200,
  requireWasmBinary: true,
});

function walk(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('build')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, exts));
    else if (!entry.name.endsWith('.gen.js') && !entry.name.endsWith('.gen.h') && exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

describe('ABDRD50 Suite Standards Compliance', () => {
  it('keeps all JS/MJS/TS/CSS files under WebUI/src, Tests, and Scripts strictly < 200 lines and main.js < 150 lines', () => {
    const files = [
      ...walk(path.join(ROOT, 'WebUI', 'src'), ['.js', '.ts', '.css']),
      ...walk(path.join(ROOT, 'Tests'), ['.js', '.ts']),
      ...walk(path.join(ROOT, 'Scripts'), ['.js', '.mjs']),
    ];
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/).length;
      const limit = f.endsWith('main.js') ? 150 : 200;
      expect(lines, `${path.relative(ROOT, f)} has ${lines} lines (limit < ${limit})`).toBeLessThan(limit);
    }
  });

  it('keeps all C++ files under Source/ and Tests/ strictly < 300 lines', () => {
    const files = [
      ...walk(path.join(ROOT, 'Source'), ['.h', '.cpp']),
      ...walk(path.join(ROOT, 'Tests'), ['.h', '.cpp']),
    ];
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/).length;
      expect(lines, `${path.relative(ROOT, f)} has ${lines} lines (limit < 300)`).toBeLessThan(300);
    }
  });

  it('has zero color literals (#hex, rgb, rgba, hsl, hsla) in CSS files', () => {
    const cssFiles = walk(path.join(ROOT, 'WebUI', 'src'), ['.css']);
    const colorRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;
    for (const f of cssFiles) {
      const content = fs.readFileSync(f, 'utf8');
      expect(colorRe.test(content), `${path.relative(ROOT, f)} contains forbidden color literal`).toBe(false);
    }
  });

  it('has zero <input type="range"> and zero bg_neutral.webp references', () => {
    const uiFiles = [
      ...walk(path.join(ROOT, 'WebUI', 'src'), ['.js', '.css']),
      path.join(ROOT, 'vite.config.js'),
    ];
    for (const f of uiFiles) {
      const content = fs.readFileSync(f, 'utf8');
      expect(/type\s*=\s*['"]range['"]/i.test(content), `${path.relative(ROOT, f)} uses input[type=range]`).toBe(false);
      expect(/bg_neutral\.webp/i.test(content), `${path.relative(ROOT, f)} references bg_neutral.webp`).toBe(false);
    }
  });

  it('imports keyboard.css before @abdsynths/shared/styles in main.js', () => {
    const mainJs = fs.readFileSync(path.join(ROOT, 'WebUI', 'src', 'main.js'), 'utf8');
    const kbdIdx = mainJs.indexOf("'@abdsynths/midi-keyb/keyboard.css'");
    const sharedIdx = mainJs.indexOf("'@abdsynths/shared/styles'");
    expect(kbdIdx).toBeGreaterThanOrEqual(0);
    expect(sharedIdx).toBeGreaterThan(kbdIdx);
  });

  it('has zero JUCE references in dry/ and Source/', () => {
    const cppFiles = [
      ...walk(path.join(ROOT, 'dry'), ['.txt', '.cmake']),
      ...walk(path.join(ROOT, 'Source'), ['.h', '.cpp']),
    ];
    for (const f of cppFiles) {
      const content = fs.readFileSync(f, 'utf8');
      expect(/juce/i.test(content), `${path.relative(ROOT, f)} references JUCE`).toBe(false);
    }
  });

  it('removes const_cast, absolute dev paths and unused wasm JS glue', () => {
    const sourceFiles = walk(path.join(ROOT, 'Source'), ['.h', '.cpp']);
    for (const f of sourceFiles) {
      const content = fs.readFileSync(f, 'utf8');
      expect(content, `${path.relative(ROOT, f)} uses const_cast`).not.toContain('const_cast');
      expect(/D:[\\/]+desarrollos/i.test(content), `${path.relative(ROOT, f)} contains a dev path`).toBe(false);
    }
    expect(fs.existsSync(path.join(ROOT, 'WebUI', 'src', 'wasm', 'abdrd50_dsp.js'))).toBe(false);
  });

  it('aligns shared ABDShared/Contracts/roland_d50_parameter_spec.json with ParameterRegistry.gen.h, registry.gen.js, and synth.manifest.json', () => {
    const schemaPath = path.resolve(ROOT, '..', 'ABDShared', 'Contracts', 'roland_d50_parameter_spec.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'synth.manifest.json'), 'utf8'));
    const registry = fs.readFileSync(path.join(ROOT, 'Source', 'Generated', 'ParameterRegistry.gen.h'), 'utf8');
    const match = registry.match(/kParameterCount\s*=\s*(\d+)/);
    expect(match).not.toBeNull();
    expect(schema.totalParameters).toBe(schema.parameters.length);
    expect(schema.totalParameters).toBe(Number(match[1]));
    expect(PARAMETERS_SPEC.parameters.length).toBe(schema.totalParameters);
    expect(manifest.productId).toBe('abdrd50');
    expect(manifest.engine.parameterSpecId).toBe('roland_d50_parameter_spec');
  });

  it('uses canonical ABDShared LA-50 FX, PG-1000 fader skin, and zero <select> in standalone LA-50 views', () => {
    const fxRack = fs.readFileSync(path.join(ROOT, 'WebUI', 'src', 'ui', 'd50FxRack.js'), 'utf8');
    const drawerSetup = fs.readFileSync(path.join(ROOT, 'WebUI', 'src', 'ui', 'drawerSetup.js'), 'utf8');
    const la50Blocks = fs.readFileSync(path.resolve(ROOT, '..', 'ABDShared', 'Components', 'SynthEngines', 'LinearArithmetic', 'la50Blocks.js'), 'utf8');
    const la50FxView = fs.readFileSync(path.resolve(ROOT, '..', 'ABDShared', 'Components', 'SynthEngines', 'LinearArithmetic', 'La50BlockFxView.js'), 'utf8');
    expect(fxRack).toContain('roland_tone_eq');
    expect(fxRack).toContain('roland_multi_chorus');
    expect(fxRack).toContain('roland_boss_reverb');
    expect(fxRack).not.toContain('roland_jv_chorus');
    expect(drawerSetup).toContain("skin: 'pg1000'");
    expect(drawerSetup).toContain("continuous: 'fader'");
    expect(la50Blocks).not.toContain("kind: 'select'");
    expect(la50FxView).not.toContain('mountKitSelect');
  });
});
