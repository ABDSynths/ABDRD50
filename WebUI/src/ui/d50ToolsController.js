import '@abdsynths/shared/components/Arpeggiator/styles/groove-arpeggiator-modal.css';
import '@abdsynths/shared/components/MidiFaceplates/styles/midi-faceplates.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-matrix.css';
import '@abdsynths/shared/assets/styles/components/mpc-pad-modal.css';
import {
  GrooveArpeggiatorModal, MidiFaceplateModal, MidiMonitorModal, PianoRollModal,
  createStandaloneArpRunner, createStandaloneMidiFxChain,
} from '@abdsynths/shared/components';
import { MpcPadModal } from '@abdsynths/shared/components/Pads/MpcPadModal.js';
import { createD50ChordController } from './d50ChordModal.js';

const D50_ARP_RATES = ['1/2', '1/4', '1/8 D', '1/8', '1/8 S', '1/8 T', '1/16', '1/16 S', '1/16 T', '1/32']
  .map((id) => ({ id, label: id, stepsPerBeat: id.startsWith('1/32') ? 8 : id.startsWith('1/16') ? 4 : id.startsWith('1/8') ? 2 : 1 }));

export function createD50ToolsController(bridge, getLocale, options = {}) {
  let arpModal = null;
  let pr = null;
  let padModal = null;
  let midiModal = null;
  let midiMon = null;
  const readBpm = () => Math.max(20, Math.min(300, Number(options.getBpm?.() ?? bridge.getBpm?.() ?? options.bpm ?? 120) || 120));
  const bpm = readBpm();
  const chordCtrl = createD50ChordController(bridge, getLocale);
  const midiFx = createStandaloneMidiFxChain({
    partCount: 1,
    bpm,
    emitNoteOn: (_p, n, v) => bridge.noteOn?.(n, v),
    emitNoteOff: (_p, n) => bridge.noteOff?.(n),
    isNativeChasePart: () => true,
    onForwardChaseParam: (_p, k, v) => bridge.setParam?.(k, v),
    getForwardedChaseParam: (_p, k) => bridge.getState?.()?.[k],
  });
  const midiModalBridge = midiFx.createModalBridge(0);
  const unsubBridge = bridge.onStateChange?.(() => midiModal?.sync?.()) || null;
  const fxBridge = {
    ...bridge,
    noteOn: (n, v) => midiFx.noteOn(0, n, v),
    noteOff: (n) => midiFx.noteOff(0, n),
  };
  const arpEngine = createStandaloneArpRunner(fxBridge, { bpm });
  let timer = null;
  const seqState = { bars: 1, ppq: 96, mode: 'chromatic', notes: [] };

  function stopPlayback() {
    if (timer) { clearTimeout(timer); timer = null; }
    pr?.setPlaying?.(false);
    bridge.allNotesOff?.();
  }

  function startPlayback(seq) {
    stopPlayback();
    const notes = Array.isArray(seq?.notes) ? seq.notes : [];
    if (!notes.length) return;
    const ppq = seq.ppq || 96;
    const totalTicks = Math.max(ppq * 4, (seq.bars || 1) * ppq * 4);
    const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    const stepMs = () => Math.max(8, Math.round(60000 / (readBpm() * ppq) * 4));
    let tick = 0;
    let nextAt = nowMs();
    const activeOff = new Map();
    pr?.setPlaying?.(true);
    const advance = () => {
      const next = tick + 4;
      for (const [n, offTick] of activeOff.entries()) {
        if (tick >= offTick) { fxBridge.noteOff(n); activeOff.delete(n); }
      }
      for (const n of notes) {
        if (n.startTick >= tick && n.startTick < next) {
          fxBridge.noteOn(n.midiNote, (n.velocity || 100) / 127);
          activeOff.set(n.midiNote, n.startTick + n.durationTicks);
        }
      }
      tick = next >= totalTicks ? 0 : next;
      pr?.setPlayhead?.(tick);
    };
    const schedule = () => {
      if (timer === null) return;
      const now = nowMs();
      let guard = 0;
      while (nextAt <= now && guard++ < 256) { advance(); nextAt += stepMs(); }
      if (nextAt < now) nextAt = now;
      timer = setTimeout(schedule, Math.max(1, Math.round(nextAt - now)));
    };
    timer = setTimeout(schedule, stepMs());
  }

  function openArpeggiator() {
    if (!arpModal) {
      arpModal = new GrooveArpeggiatorModal({
        partIndex: 0, locale: getLocale(), stepCount: 32, maxOctaves: 3, swingMin: 50, swingMax: 100, rates: D50_ARP_RATES,
        initialState: { enabled: false, motif: 0, octaves: 1, rate: '1/16', gate: 50, swing: 50 },
        onParamChange: (k, v) => arpEngine.setParam(k, v),
        onStepChange: (i, st) => arpEngine.setStep(i, st),
      });
    }
    arpModal.open?.();
  }

  function openPianoRoll() {
    if (!pr) {
      pr = new PianoRollModal({
        title: 'ABDRD50 — Piano Roll', locale: getLocale(),
        bars: seqState.bars, ppq: seqState.ppq, mode: 'chromatic', notes: seqState.notes,
        onAuditionNote: (note, down) => (down ? fxBridge.noteOn(note, 0.85) : fxBridge.noteOff(note)),
        onPlay: (seq) => startPlayback(seq),
        onStop: () => stopPlayback(),
        onClose: () => { stopPlayback(); const cur = pr?.getSequence?.(); if (cur) Object.assign(seqState, cur); },
      });
    }
    pr.open?.();
  }

  function openMpcPads() {
    if (!padModal) {
      padModal = new MpcPadModal({
        partIndex: 0, locale: getLocale(), bpm, allowedModes: ['chromatic', 'chords', '16_levels'],
        onPadTrigger: (_part, _idx, note, vel) => fxBridge.noteOn(note, Math.max(0.01, Math.min(1, (vel ?? 100) / 127))),
        onPadRelease: (_part, _idx, note) => fxBridge.noteOff(note),
      });
    }
    padModal.syncPart(0, { kind: 'chromatic', name: bridge.getPresetName?.() || 'D-50 Patch', drumKitPads: [] });
    padModal.open(0);
  }

  function openMidiEffects(algoId = 'chase') {
    if (!midiModal) {
      midiModal = new MidiFaceplateModal({
        partIndex: 0, partCount: 1, mode: 'fx_rack', algoId, locale: getLocale(), bridge: midiModalBridge,
      });
    }
    midiModal.toggle(0, algoId, midiModalBridge);
  }

  function openMidiMonitor() {
    if (!midiMon) {
      midiMon = new MidiMonitorModal({ id: 'd50-midi-monitor', title: 'ABDRD50 — MIDI Monitor', locale: getLocale() });
      midiMon.wrapBridge(bridge, { dir: 'int', source: 'ABDRD50' });
    }
    midiMon.toggle();
  }

  return {
    openArpeggiator,
    openChordMemory: () => chordCtrl.open(),
    openMidiEffects,
    openMidiMonitor,
    recordChordNote: (n, on) => chordCtrl.recordNote(n, on),
    handleKeyboardNote: (n, on, vel = 0.85) => {
      chordCtrl.recordNote(n, on);
      if (arpEngine.handleNote(n, on)) return true;
      if (on) midiFx.noteOn(0, n, vel);
      else midiFx.noteOff(0, n);
      return true;
    },
    openPianoRoll,
    openMpcPads,
    setLocale: (loc) => { chordCtrl.setLocale(loc); padModal?.setLocale?.(loc); midiMon?.setLocale?.(loc); },
    destroy() {
      unsubBridge?.();
      stopPlayback();
      midiFx.destroy();
      arpEngine.destroy();
      chordCtrl.destroy();
      arpModal?.destroy?.(); arpModal = null;
      pr?.destroy?.(); pr = null;
      padModal?.destroy?.(); padModal = null;
      midiModal?.close?.(); midiModal = null;
      midiMon?.destroy?.(); midiMon = null;
    },
  };
}
