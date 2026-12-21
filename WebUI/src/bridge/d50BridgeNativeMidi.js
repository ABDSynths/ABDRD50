/**
 * ABDRD50 -- bridge/d50BridgeNativeMidi.js
 * Entrada MIDI nativa (el host emite `onMidiIn` con los controladores que llegan
 * al motor) para MIDI Learn. No reenvía nada al motor: las notas y el resto del
 * MIDI ya se procesan en C++ desde el evento CLAP original.
 */
export function createNativeMidiInput(win) {
  const callbacks = new Set();
  let unsubscribe = null;
  const native = win?.__ABD_BRIDGE__;

  if (typeof native?.on === 'function') {
    const off = native.on('onMidiIn', (payload) => {
      const raw = payload?.data ?? payload?.bytes ?? payload;
      if (!raw || typeof raw.length !== 'number' || raw.length < 2) return;
      const bytes = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
      for (const cb of callbacks) cb(bytes, payload);
    });
    if (typeof off === 'function') unsubscribe = off;
  }

  return {
    onMidiIn(cb) {
      if (typeof cb !== 'function') return () => {};
      callbacks.add(cb);
      return () => callbacks.delete(cb);
    },
    destroy() {
      try { unsubscribe?.(); } catch { /* ignore */ }
      unsubscribe = null;
      callbacks.clear();
    },
  };
}
