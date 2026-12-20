import '@abdsynths/shared/components/PerformanceDeck/performanceDeck.css';
import {
  Knob,
  PerformanceDeck,
  createLiveSysExInspector,
  createModalDialog,
} from '@abdsynths/shared/components';
import { resolvePerformanceMap } from '@abdsynths/shared/components/performance-map';
import { getParameterSpec } from '@abdsynths/shared/contracts/parameter-catalog';
import { LA50_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { kitNormToRaw, kitSpecToNorm } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

import { resolveD50ContractId } from '../bridge/d50HardwareMidiOut.js';

const contractIdToBridgeKey = (paramId) => {
  const id = resolveD50ContractId(paramId);
  return (id.startsWith('u_') || id.startsWith('l_')) ? id.replace(/_/g, '.') : id;
};

const resolveLa50Spec = (bridgeKey) => {
  const id = String(bridgeKey || '');
  const base = id.replace(/^(?:u|l)\./, '').replace(/^(?:p1|p2)\./, '');
  if (LA50_PARAM_SPECS[base]) return LA50_PARAM_SPECS[base];
  if (LA50_PARAM_SPECS[id]) return LA50_PARAM_SPECS[id];
  const cat = getParameterSpec('roland_d50')?.parameters?.find((p) => p.id === resolveD50ContractId(id));
  return cat ? { min: cat.domainMin ?? cat.min ?? 0, max: cat.domainMax ?? cat.max ?? 100, defaultValue: cat.default ?? 0, intStep: true } : null;
};

export function createD50ToolsModals(bridge) {
  let probeDialog = null;
  let sysexInspector = null;
  let perfDeck = null;
  let perfMap = null;
  let unsubPerf = null;
  let unsubSysEx = null;
  let freqKnob = null;
  let lvlKnob = null;

  function openDiagnosticProbe() {
    if (!probeDialog) {
      probeDialog = createModalDialog({ id: 'd50-probe-dialog', badge: 'PROBE', title: t('modals.probeTitle'), closeLabel: t('modals.close') });
      const body = document.createElement('div');
      body.className = 'd50-modal-grid';
      let enabled = false; let freqHz = 440; let level = 0.25; let waveform = 0;
      const toggle = document.createElement('button');
      toggle.type = 'button'; toggle.className = 'abd-engine-btn';
      const wfGroup = document.createElement('div');
      wfGroup.className = 'd50-route-group'; wfGroup.setAttribute('role', 'group'); wfGroup.setAttribute('aria-label', t('modals.probeWave'));
      const wfBtns = ['Sine', 'Saw', 'WhiteNoise', 'Impulse 1Hz'].map((name, idx) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'd50-route-btn'; b.textContent = name;
        b.addEventListener('click', () => { waveform = idx; sync(); });
        wfGroup.appendChild(b);
        return b;
      });
      const knobsRow = document.createElement('div');
      knobsRow.className = 'd50-probe-knobs';
      const freqHost = document.createElement('div');
      const lvlHost = document.createElement('div');
      knobsRow.append(freqHost, lvlHost);
      const sync = () => {
        toggle.textContent = `${t('modals.probeEnable')}: ${enabled ? 'ON' : 'OFF'}`;
        toggle.setAttribute('aria-pressed', String(enabled));
        wfBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === waveform)));
        void bridge.setDiagnosticProbe?.({ enabled, freqHz, level, waveform });
      };
      freqKnob = new Knob(freqHost, {
        skin: 'ms2000',
        label: t('modals.probeFreq'),
        min: 20,
        max: 4000,
        value: freqHz,
        formatValue: (v) => `${Math.round(v)} Hz`,
        onChange: (v) => { freqHz = Math.round(v); sync(); },
      });
      lvlKnob = new Knob(lvlHost, {
        skin: 'ms2000',
        label: t('modals.probeLevel'),
        min: 0,
        max: 1,
        value: level,
        formatValue: (v) => `${Math.round(v * 100)}%`,
        onChange: (v) => { level = v; sync(); },
      });
      toggle.addEventListener('click', () => { enabled = !enabled; sync(); });
      body.append(toggle, wfGroup, knobsRow);
      probeDialog.body.appendChild(body);
      sync();
    }
    probeDialog.open();
  }

  function openSysExInspector() {
    if (!sysexInspector) {
      const initial = bridge.exportCurrentPatchSyxBytes?.() || new Uint8Array(0);
      sysexInspector = createLiveSysExInspector({
        title: t('modals.sysexTitle'),
        floating: true,
        initialBuffer: initial,
        onByteEdited: ({ buffer }) => {
          if (buffer?.length) void bridge.importSyxBuffer?.(buffer);
        },
      });
      unsubSysEx = bridge.onSysExTraffic?.(() => {
        const latest = bridge.exportCurrentPatchSyxBytes?.();
        if (latest?.length) sysexInspector?.updateBuffer?.(latest);
      }) || null;
    }
    const cur = bridge.exportCurrentPatchSyxBytes?.();
    if (cur?.length) sysexInspector.updateBuffer(cur);
    sysexInspector.show();
  }

  function collectNormValues() {
    const spec = getParameterSpec('roland_d50');
    const out = {};
    for (const p of (spec?.parameters || [])) {
      const bridgeKey = contractIdToBridgeKey(p.id);
      const sp = resolveLa50Spec(bridgeKey);
      const raw = bridge.getParam?.(bridgeKey) ?? sp?.defaultValue ?? p.default ?? 0;
      out[p.id] = sp ? kitSpecToNorm(sp, raw) : Number(raw) || 0;
    }
    return out;
  }

  function openPerfDeck() {
    const spec = getParameterSpec('roland_d50');
    if (!perfDeck) {
      perfMap = resolvePerformanceMap(spec);
      perfDeck = new PerformanceDeck(document.body, {
        layout: 'modeless',
        inlineEdit: true,
        hasPinToggle: true,
        onParamChange: (paramId, norm01) => {
          const bridgeKey = contractIdToBridgeKey(paramId);
          const sp = resolveLa50Spec(bridgeKey);
          if (sp) bridge.setParam?.(bridgeKey, kitNormToRaw(sp, norm01));
          else bridge.setParam?.(bridgeKey, norm01);
        },
        onMapChange: (nextMap) => { perfMap = nextMap; },
      });
      unsubPerf = bridge.onStateChange?.(() => {
        if (perfDeck?.isOpen) perfDeck.setValues?.(collectNormValues());
      });
    }
    perfDeck.setEngineContext({
      badge: 'D-50',
      title: bridge.getPresetName?.() || 'ABDRD50',
      accentColorVar: 'var(--color-accent)',
      spec,
      map: perfMap,
      values: collectNormValues(),
    });
    perfDeck.open();
  }

  return {
    openDiagnosticProbe,
    openSysExInspector,
    openPerfDeck,
    destroy() {
      unsubPerf?.();
      unsubSysEx?.();
      freqKnob?.destroy?.();
      lvlKnob?.destroy?.();
      probeDialog?.destroy?.();
      sysexInspector?.destroy?.();
      perfDeck?.destroy?.();
    },
  };
}
