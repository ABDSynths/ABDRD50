/**
 * ABDRD50 -- ui/midiLearn.js
 * MIDI Learn sobre el módulo compartido @abdsynths/shared: aprende un control
 * MIDI con un mensaje, mueve el parámetro D-50 y guarda el mapa por perfil de
 * controlador. Los helpers de parámetros, mensaje, almacenamiento y cajón
 * viven en submódulos.
 */
import {
  createMidiLearnStore,
  attachMidiLearnUI,
  createMidiLearnPersistence,
} from '@abdsynths/shared/components/midiLearn.js';
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';
import {
  midiLearnParameters,
  paramValueFromNorm,
  annotateParamIndexes,
  getParamSpec,
  getParamMeta,
  d50BridgeKeyFor,
} from './midiLearnParams.js';
import { midiMessageToLearnInput } from './midiLearnMessage.js';
import {
  DEFAULT_CONTROLLER_PROFILE,
  MIDI_LEARN_STORAGE_PREFIX,
  midiLearnStorageKey,
} from './midiLearnStorage.js';
import { createMidiLearnDrawer, onContextMenuCapture } from './midiLearnDrawer.js';

export {
  MIDI_LEARN_STORAGE_PREFIX,
  midiLearnStorageKey,
  midiLearnParameters,
  paramValueFromNorm,
  annotateParamIndexes,
  getParamMeta,
  getParamSpec,
  d50BridgeKeyFor,
  midiMessageToLearnInput,
};

function normalizeProfile(name) {
  const clean = String(name ?? '').trim();
  return clean || DEFAULT_CONTROLLER_PROFILE;
}

/** Crea la instancia de MIDI Learn vinculada a un bridge D-50. */
export function createD50MidiLearn(bridge, options = {}) {
  const doc = options.document || (typeof document !== 'undefined' ? document : null);
  const getLocale = options.getLocale || (() => 'es');
  const synthName = options.synthName || 'ABDRD50';
  const explicitProfile = options.profile ? normalizeProfile(options.profile) : '';
  let profile = explicitProfile || DEFAULT_CONTROLLER_PROFILE;
  let autoProfile = Boolean(options.autoProfile !== false && !explicitProfile);
  let persistence = createMidiLearnPersistence({ storageKey: midiLearnStorageKey(profile) });

  const store = createMidiLearnStore({
    persist: false,
    learnTimeoutMs: options.learnTimeoutMs ?? 10000,
    onApplyParam: (index, key, norm) => {
      const spec = getParamSpec(key) || PARAMETERS_SPEC.parameters[index];
      if (!spec) return;
      bridge?.setParam?.(d50BridgeKeyFor(spec), paramValueFromNorm(spec, norm));
    },
  });

  let savedJson = JSON.stringify(store.getState().mappings);

  function loadMapForProfile(name) {
    profile = normalizeProfile(name);
    persistence = createMidiLearnPersistence({ storageKey: midiLearnStorageKey(profile) });
    const saved = persistence.loadLocal();
    const list = Array.isArray(saved) ? saved : (Array.isArray(saved?.mappings) ? saved.mappings : []);
    if (list.length > 0) store.importJson({ mappings: list });
    else store.clearAll();
    savedJson = JSON.stringify(store.getState().mappings);
  }

  const unsubscribeStore = store.subscribe((state) => {
    const json = JSON.stringify(state.mappings);
    if (json === savedJson) return;
    savedJson = json;
    persistence.save(state.mappings);
  });

  /** Cambia el perfil de controlador activo y carga su mapa guardado. */
  function setProfile(name, opts = {}) {
    if (opts.manual !== false) autoProfile = false;
    const next = normalizeProfile(name);
    if (next === profile && opts.force !== true) return profile;
    loadMapForProfile(next);
    return profile;
  }

  /** Procesa bytes MIDI entrantes; devuelve true si MIDI Learn los consume. */
  function handleMidiBytes(data, portName = '') {
    if (autoProfile && String(portName || '').trim()) {
      autoProfile = false;
      const first = normalizeProfile(portName);
      if (first !== profile) {
        const prev = store.getState();
        loadMapForProfile(first);
        if (prev.isLearning) store.startLearning(prev.learningTargetIndex, prev.learningTargetKey, prev.learnMode);
      }
    }
    const input = midiMessageToLearnInput(data);
    if (!input) return false;
    return store.handleIncomingMidi(input).consumed === true;
  }

  // ---- Drawer -------------------------------------------------------------
  const drawer = createMidiLearnDrawer(doc, {
    store,
    parameters: midiLearnParameters(),
    synthName,
    getLocale,
    getProfile: () => profile,
    onProfileChange: (name) => { setProfile(name); },
    onClose: () => {},
  });

  function openDrawer(focusParamIndex = -1) {
    if (!doc) return;
    annotateParamIndexes(doc);
    drawer.openDrawer(focusParamIndex);
  }

  function closeDrawer() {
    drawer.closeDrawer();
  }

  function toggleDrawer() {
    drawer.toggleDrawer();
  }

  // ---- Start / stop -------------------------------------------------------
  let ui = null;
  let observer = null;
  let contextHandler = null;
  let unsubNativeMidi = null;

  function start() {
    if (!doc?.body || ui) return;
    annotateParamIndexes(doc);
    unsubNativeMidi = bridge?.onNativeMidiIn?.((data) => { handleMidiBytes(data); });
    contextHandler = (e) => onContextMenuCapture(e, doc);
    doc.body.addEventListener('contextmenu', contextHandler, true);
    ui = attachMidiLearnUI({
      store,
      root: doc.body,
      getParamMeta,
      onOpenDrawer: (focusIndex) => openDrawer(Number.isFinite(focusIndex) ? focusIndex : -1),
    });
    // Tabs and drawers rebuild controls, so new nodes need their index again.
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(() => annotateParamIndexes(doc));
      observer.observe(doc.body, { childList: true, subtree: true });
    }
  }

  function destroy() {
    unsubscribeStore?.();
    unsubNativeMidi?.(); unsubNativeMidi = null;
    observer?.disconnect();
    observer = null;
    if (contextHandler) doc?.body?.removeEventListener('contextmenu', contextHandler, true);
    contextHandler = null;
    ui?.destroy?.();
    ui = null;
    drawer.destroy();
  }

  return {
    store,
    start,
    destroy,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    handleMidiBytes,
    setProfile,
    loadMapForProfile,
    refreshAnnotations: () => annotateParamIndexes(doc),
    getProfile: () => profile,
    getStorageKey: () => midiLearnStorageKey(profile),
  };
}
