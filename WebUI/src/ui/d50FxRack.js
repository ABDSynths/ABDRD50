import { FxFaceplateModal, FxRackChassisPanel, MultiBusFxRackModal } from '@abdsynths/shared/components';

export function createD50FxRackController(bridge, getLocale) {
  let panel = null;
  let faceplate = null;
  let topoModal = null;
  let activeTone = 'u';
  const savedMix = [100, 35, 35];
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
      { algoId: 'roland_tone_eq', engine: 64, name: `Roland LA-50 Parametric Tone EQ (${t === 'u' ? 'UPPER' : 'LOWER'})`, mixKey: null, scale: 100, p1Key: `${t}.lowEqGain`, p2Key: `${t}.highEqGain`, p1Scale: 24, p1Offset: 12 },
      { algoId: 'roland_multi_chorus', engine: 63, name: `Roland LA-50 BBD Multi-Chorus (${t === 'u' ? 'UPPER' : 'LOWER'})`, mixKey: `${t}.chorusBalance`, scale: 100, p1Key: `${t}.chorusRate`, p2Key: `${t}.chorusDepth` },
      { algoId: isMt32 ? 'roland_mt32_reverb' : 'roland_boss_reverb', engine: isMt32 ? 62 : 61, name: isMt32 ? 'Roland MT-32 / CM-32L Boss Reverb' : 'Roland LA-50 Boss Reverb (MB87136)', mixKey: 'reverbBalance', scale: 100, p1Key: 'reverbType', p2Key: 'reverbBalance', p1Scale: 31 },
    ];
  };

  const readSlots = () => getBays().map((b, i) => ({
    slot: i,
    engine: b.engine,
    algoId: b.algoId,
    name: b.name,
    bypass: bypassed[i],
    mix: b.mixKey ? num(b.mixKey, savedMix[i]) / b.scale : (bypassed[i] ? 0 : 1),
    p1: (num(b.p1Key, 0) + (b.p1Offset || 0)) / (b.p1Scale || 100),
    p2: (num(b.p2Key, 0) + (b.p1Offset || 0)) / 100,
    chainTarget: -1,
    params: { [b.p1Key]: num(b.p1Key, 0), [b.p2Key]: num(b.p2Key, 0) },
  }));

  function buildFaceplateBridge(bayIdx, b) {
    const t = activeTone === 'l' ? 'l' : 'u';
    const isEq = b.algoId === 'roland_tone_eq';
    const isChr = b.algoId === 'roland_multi_chorus';
    const readNorm = (key) => {
      if (isEq) {
        if (key === 'lowGain') return (num(`${t}.lowEqGain`, 0) + 12) / 24;
        if (key === 'lowFreq') return num(`${t}.lowEqFreq`, 4) / 15;
        if (key === 'highGain') return (num(`${t}.highEqGain`, 0) + 12) / 24;
        if (key === 'highFreq') return num(`${t}.highEqFreq`, 10) / 21;
        if (key === 'highQ') return num(`${t}.highEqQ`, 2) / 8;
        return bypassed[bayIdx] ? 0 : 1;
      }
      if (isChr) {
        if (key === 'chorusMode') return num(`${t}.chorusType`, 0) / 7;
        if (key === 'rate') return num(`${t}.chorusRate`, 40) / 100;
        if (key === 'depth') return num(`${t}.chorusDepth`, 50) / 100;
        return num(`${t}.chorusBalance`, 35) / 100;
      }
      if (key === 'program' || key === 'revMode') return num('reverbType', 0) / 31;
      if (key === 'outputMode') return num('outputMode', 0) / 3;
      if (key === 'chipMode') return (Math.round(num('modelProfile', 0)) === 2 || Math.round(num('modelProfile', 0)) === 3) ? 1 : 0;
      return num('reverbBalance', 35) / 100;
    };
    const writeNorm = (key, val) => {
      const v = Math.max(0, Math.min(1, Number(val) || 0));
      if (isEq) {
        if (key === 'lowGain') bridge.setParam?.(`${t}.lowEqGain`, Math.round(v * 24 - 12));
        else if (key === 'lowFreq') bridge.setParam?.(`${t}.lowEqFreq`, Math.round(v * 15));
        else if (key === 'highGain') bridge.setParam?.(`${t}.highEqGain`, Math.round(v * 24 - 12));
        else if (key === 'highFreq') bridge.setParam?.(`${t}.highEqFreq`, Math.round(v * 21));
        else if (key === 'highQ') bridge.setParam?.(`${t}.highEqQ`, Math.round(v * 8));
        return;
      }
      if (isChr) {
        if (key === 'chorusMode') bridge.setParam?.(`${t}.chorusType`, Math.round(v * 7));
        else if (key === 'rate') bridge.setParam?.(`${t}.chorusRate`, Math.round(v * 100));
        else if (key === 'depth') bridge.setParam?.(`${t}.chorusDepth`, Math.round(v * 100));
        else bridge.setParam?.(`${t}.chorusBalance`, Math.round(v * 100));
        return;
      }
      if (key === 'program' || key === 'revMode') bridge.setParam?.('reverbType', Math.round(v * 31));
      else if (key === 'outputMode') bridge.setParam?.('outputMode', Math.round(v * 3));
      else if (key === 'level' || key === 'mix') bridge.setParam?.('reverbBalance', Math.round(v * 100));
    };
    return {
      getDescriptor: () => ({ algoId: b.algoId, name: b.name }),
      getSlotAlgoId: () => b.algoId,
      getParam: readNorm,
      setParam: writeNorm,
      getSlotParam: (_idx, key) => readNorm(key),
      setSlotParam: (_idx, key, val) => writeNorm(key, val),
      isBypassed: () => bypassed[bayIdx],
      muteSendBus: (_idx, muted) => {
        bypassed[bayIdx] = Boolean(muted);
        if (b.mixKey) bridge.setParam?.(b.mixKey, bypassed[bayIdx] ? 0 : savedMix[bayIdx]);
        sync();
      },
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
    bypassed[bayIdx] = Boolean(nextBypass);
    if (b.mixKey) {
      if (bypassed[bayIdx]) { savedMix[bayIdx] = num(b.mixKey, 35); bridge.setParam?.(b.mixKey, 0); }
      else bridge.setParam?.(b.mixKey, savedMix[bayIdx] > 1 ? savedMix[bayIdx] : 35);
    } else if (bypassed[bayIdx]) {
      bridge.setParam?.(`${activeTone}.lowEqGain`, 0);
      bridge.setParam?.(`${activeTone}.highEqGain`, 0);
    }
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

  function setActiveTone(tp) { activeTone = tp === 'l' ? 'l' : 'u'; sync(); }
  function sync() { panel?.setSlots?.(readSlots()); }
  function setLocale(loc) { panel?.setLocale?.(loc); faceplate?.setLocale?.(loc); topoModal?.setLocale?.(loc); }
  function destroy() { topoModal?.destroy?.(); topoModal = null; faceplate?.destroy?.(); faceplate = null; panel?.destroy?.(); panel = null; }

  return { mount, setActiveTone, sync, openTopology, toggle: () => panel?.toggle?.(), setLocale, destroy };
}
