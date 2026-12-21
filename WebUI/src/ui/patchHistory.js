import { createHistoryManager } from '@abdsynths/shared/components';
import { safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';

const stripTransient = (raw = {}) => {
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k !== 'gate' && k !== 'sounding' && k !== 'presetName' && k !== 'syxHex') out[k] = v;
  }
  return out;
};

export function createD50PatchHistory(bridge, { onRestored, onStatus } = {}) {
  const history = createHistoryManager({ maxSteps: 50, coalesceMs: 350 });
  const capture = () => ({
    presetIndex: bridge.getPresetIndex?.() ?? 0,
    params: stripTransient(bridge.getState?.() || {}),
  });

  let applying = false;
  let applyChain = Promise.resolve(false);
  let lastSnap = capture();
  history.init(lastSnap);

  const unsubStatus = history.onChange((st) => onStatus?.(st));
  const unsubBridge = bridge.onStateChange?.(() => {
    if (applying) return;
    const next = capture();
    const changed = Object.keys(next.params).filter((k) => next.params[k] !== lastSnap.params[k]);
    if (!changed.length && next.presetIndex === lastSnap.presetIndex) return;
    const label = changed.length === 1 ? changed[0] : `preset-${next.presetIndex}`;
    history.push(next, label, { coalesceKey: changed.length === 1 ? changed[0] : null });
    lastSnap = next;
  });

  const applyNow = async (snap) => {
    if (!snap) return false;
    applying = true;
    try {
      if (Number.isFinite(snap.presetIndex) && snap.presetIndex !== bridge.getPresetIndex?.()) {
        try { await bridge.loadFactoryPreset?.(snap.presetIndex); } catch { /* keep applying stored params */ }
      }
      for (const [k, v] of Object.entries(snap.params || {})) {
        if (bridge.getParam?.(k) !== v) safeSetBridgeParam(bridge, k, v);
      }
      lastSnap = capture();
    } finally {
      applying = false;
    }
    onRestored?.();
    return true;
  };

  const applySnapshot = (snap) => {
    applyChain = applyChain.then(() => applyNow(snap), () => applyNow(snap));
    return applyChain;
  };
  const step = (method) => { const r = history[method](); return r ? applySnapshot(r.state) : Promise.resolve(false); };
  const undo = () => step('undo');
  const redo = () => step('redo');

  const onKeyDown = (e) => {
    const tag = e.target?.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = String(e.key || '').toUpperCase();
    if (key === 'Z') {
      e.preventDefault();
      if (e.shiftKey) void redo(); else void undo();
    } else if (key === 'Y') {
      e.preventDefault();
      void redo();
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown);

  const reset = () => {
    lastSnap = capture();
    history.init(lastSnap, { resetBaseline: true });
  };

  return {
    undo, redo, reset,
    getStatus: () => history.getStatus(),
    destroy: () => {
      unsubStatus?.();
      unsubBridge?.();
      if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown);
    },
  };
}
