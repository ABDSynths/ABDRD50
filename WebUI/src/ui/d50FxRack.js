import { FxFaceplateModal, FxRackChassisPanel, MultiBusFxRackModal } from '@abdsynths/shared/components';

const EQ_OFFSET = 12;
const EQ_RANGE = 24;
const CC_RANGE = 100;

export function createD50FxRackController(bridge, getLocale) {
  let panel = null;
  let faceplate = null;
  let topoModal = null;
  let activeTone = 'u';
  const savedMix = [100, 35, 35];
  const savedEq = [null, null];
  const bypassed = [false, false, false];
  const num = (k, def = 0) => {
    const v = Number(bridge.getParam?.(k));
    return Number.isFinite(v) ? v : def;
  };

  const getBays = () => {
    const t = activeTone === 'l' ? 'l' : 'u';
    const prof = Math.round(num('modelProfile', 0));
    const isMt32 = prof >= 1 && prof <= 4;
    return [
      { algoId: 'roland_tone_eq', engine: 64, name: `Roland LA-50 Parametric Tone EQ (${t === 'u' ? 'UPPER' : 'LOWER'})`, mixKey: null, scale: CC_RANGE, p1Key: `${t}.lowEqGain`, p2Key: `${t}.highEqGain`, p1Scale: EQ_RANGE, p1Offset: EQ_OFFSET, p2Scale: EQ_RANGE, p2Offset: EQ_OFFSET },
      { algoId: 'roland_multi_chorus', engine: 63, name: `Roland LA-50 BBD Multi-Chorus (${t === 'u' ? 'UPPER' : 'LOWER'})`, mixKey: `${t}.chorusBalance`, scale: CC_RANGE, p1Key: `${t}.chorusRate`, p2Key: `${t}.chorusDepth` },
      { algoId: isMt32 ? 'roland_mt32_reverb' : 'roland_boss_reverb', engine: isMt32 ? 62 : 61, name: isMt32 ? 'Roland MT-32 / CM-32L Boss Reverb' : 'Roland LA-50 Boss Reverb (MB87136)', mixKey: 'reverbBalance', scale: CC_RANGE, p1Key: 'reverbType', p2Key: 'reverbBalance', p1Scale: 31 },
    ];
  };

  const readSlots = () => getBays().map((b, i) => ({
    slot: i,
    engine: b.engine,
    algoId: b.algoId,
    name: b.name,
    bypass: bypassed[i],
    mix: b.mixKey ? num(b.mixKey, savedMix[i]) / (b.scale || CC_RANGE) : (bypassed[i] ? 0 : 1),
    p1: (num(b.p1Key, 0) + (b.p1Offset || 0)) / (b.p1Scale || CC_RANGE),
    p2: (num(b.p2Key, 0) + (b.p2Offset || 0)) / (b.p2Scale || CC_RANGE),
    chainTarget: -1,
    params: { [b.p1Key]: num(b.p1Key, 0), [b.p2Key]: num(b.p2Key, 0) },
  }));

  function buildFaceplateBridge(bayIdx, b) {
    const t = activeTone === 'l' ? 'l' : 'u';
    const isEq = b.algoId === 'roland_tone_eq';
    const isChr = b.algoId === 'roland_multi_chorus';
    const eqMap = {
      lowGain: [`${t}.lowEqGain`, 0, EQ_OFFSET, EQ_RANGE],
      lowFreq: [`${t}.lowEqFreq`, 4, 0, 15],
      highGain: [`${t}.highEqGain`, 0, EQ_OFFSET, EQ_RANGE],
      highFreq: [`${t}.highEqFreq`, 10, 0, 21],
      highQ: [`${t}.highEqQ`, 2, 0, 8],
    };
    const chrMap = {
      chorusMode: [`${t}.chorusType`, 0, 7],
      rate: [`${t}.chorusRate`, 40, CC_RANGE],
      depth: [`${t}.chorusDepth`, 50, CC_RANGE],
      balance: [`${t}.chorusBalance`, 35, CC_RANGE],
    };
    const revMap = {
      program: ['reverbType', 0, 31],
      revMode: ['reverbType', 0, 31],
      outputMode: ['outputMode', 0, 3],
      level: ['reverbBalance', 35, CC_RANGE],
      mix: ['reverbBalance', 35, CC_RANGE],
    };
    const readNorm = (key) => {
      if (isEq) {
        const d = eqMap[key];
        return d ? (num(d[0], d[1]) + d[2]) / d[3] : (bypassed[bayIdx] ? 0 : 1);
      }
      if (isChr) {
        const [param, def, range] = chrMap[key] || chrMap.balance;
        return num(param, def) / range;
      }
      if (key === 'chipMode') {
        const prof = Math.round(num('modelProfile', 0));
        return prof === 2 || prof === 3 ? 1 : 0;
      }
      const [param, def, range] = revMap[key] || revMap.mix;
      return num(param, def) / range;
    };
    const writeNorm = (key, val) => {
      const v = Math.max(0, Math.min(1, Number(val) || 0));
      if (isEq) {
        const d = eqMap[key];
        if (d) bridge.setParam?.(d[0], Math.round(v * d[3] - d[2]));
        return;
      }
      if (isChr) {
        const [param, , range] = chrMap[key] || chrMap.balance;
        bridge.setParam?.(param, Math.round(v * range));
        return;
      }
      const d = revMap[key];
      if (d) bridge.setParam?.(d[0], Math.round(v * d[2]));
    };
    return {
      getDescriptor: () => ({ algoId: b.algoId, name: b.name }),
      getSlotAlgoId: () => b.algoId,
      getParam: readNorm,
      setParam: writeNorm,
      getSlotParam: (_idx, key) => readNorm(key),
      setSlotParam: (_idx, key, val) => writeNorm(key, val),
      isBypassed: () => bypassed[bayIdx],
      muteSendBus: (_idx, muted) => toggleBypass(bayIdx, muted),
    };
  }

  const openFaceplate = (bayIdx) => {
    const b = getBays()[bayIdx];
    if (!b) return;
    if (!faceplate) faceplate = new FxFaceplateModal({ locale: getLocale() });
    faceplate.open(bayIdx, b.algoId, b.name, buildFaceplateBridge(bayIdx, b));
  };

  const toggleBypass = (bayIdx, nextBypass) => {
    const b = getBays()[bayIdx];
    if (!b) return;
    const t = activeTone === 'l' ? 'l' : 'u';
    const gestureKey = `fx-bay-${bayIdx}`;
    bridge.beginGesture?.(gestureKey);
    bypassed[bayIdx] = Boolean(nextBypass);
    if (b.mixKey) {
      if (bypassed[bayIdx]) { savedMix[bayIdx] = num(b.mixKey, 35); bridge.setParam?.(b.mixKey, 0); }
      else bridge.setParam?.(b.mixKey, savedMix[bayIdx] > 1 ? savedMix[bayIdx] : 35);
    } else if (b.algoId === 'roland_tone_eq') {
      const lowKey = `${t}.lowEqGain`, highKey = `${t}.highEqGain`;
      if (bypassed[bayIdx]) {
        savedEq[bayIdx] = { tone: t, low: num(lowKey, 0), high: num(highKey, 0) };
        bridge.setParam?.(lowKey, 0); bridge.setParam?.(highKey, 0);
      } else {
        const saved = savedEq[bayIdx];
        if (saved && saved.tone === t) { bridge.setParam?.(lowKey, saved.low); bridge.setParam?.(highKey, saved.high); }
        savedEq[bayIdx] = null;
      }
    }
    bridge.endGesture?.(gestureKey);
    sync();
  };

  const openTopology = () => {
    if (!topoModal) {
      topoModal = new MultiBusFxRackModal({
        inputMode: 'single', enableSidechainConfig: false, locale: getLocale(),
        initialTopology: Math.max(0, Math.min(3, Math.round(num('outputMode', 0)))),
        initialSendTargets: [0, 1, 2, -1],
        getRackSlots: readSlots, onOpenFaceplate: openFaceplate,
        bridge: {
          setTopology: (t) => bridge.setParam?.('outputMode', Math.max(0, Math.min(3, Number(t) | 0))),
          setBusMute: (i, m) => toggleBypass(i, m),
        },
      });
    }
    topoModal.toggle();
  };

  function mount(hostEl) {
    if (!hostEl) return;
    panel = new FxRackChassisPanel(hostEl, {
      orientation: 'horizontal', slotCount: 3, collapsible: true, initialCollapsed: true,
      collapsedLabel: 'ROLAND D-50 LA-32 FX RACK (EQ · CHORUS · REVERB)',
      inputMode: 'single', lockedSlots: true, showTopology: true, locale: getLocale(),
      getSlots: readSlots,
      onOpenTopology: openTopology,
      onOpenFaceplate: openFaceplate,
      onToggleBypass: toggleBypass,
      onMixChange: (bayIdx, mix01) => {
        const b = getBays()[bayIdx];
        if (!b || !b.mixKey) return;
        bypassed[bayIdx] = false;
        const val = Math.round(mix01 * b.scale);
        savedMix[bayIdx] = val;
        bridge.setParam?.(b.mixKey, val);
      },
    });
  }

  let lastPresetSig = `${bridge.getPresetIndex?.() ?? ''}:${bridge.getPresetName?.() ?? ''}`;
  const clearBypass = () => { bypassed.fill(false); savedEq.fill(null); };
  function setActiveTone(tp) { activeTone = tp === 'l' ? 'l' : 'u'; sync(); }
  function sync() {
    const sig = `${bridge.getPresetIndex?.() ?? ''}:${bridge.getPresetName?.() ?? ''}`;
    if (sig !== lastPresetSig) { lastPresetSig = sig; clearBypass(); }
    panel?.setSlots?.(readSlots());
  }
  function resetBypass() { clearBypass(); savedMix.splice(0, savedMix.length, 100, 35, 35); sync(); }
  function setLocale(loc) { panel?.setLocale?.(loc); faceplate?.setLocale?.(loc); topoModal?.setLocale?.(loc); }
  function destroy() { topoModal?.destroy?.(); topoModal = null; faceplate?.destroy?.(); faceplate = null; panel?.destroy?.(); panel = null; }

  return { mount, setActiveTone, sync, resetBypass, openTopology, toggle: () => panel?.toggle?.(), setLocale, destroy };
}
