import { createGlobalSettingsModal } from '@abdsynths/shared/components';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { createFileDropRouter } from '@abdsynths/shared/utils/FileDropRouter.js';
import { t } from '../i18n/index.js';

export function createD50SettingsController(bridge, hooks = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  let destroyed = false;
  let cachedMidi = { isStandalone: true, inputs: [], outputs: [] };
  let cachedAudio = {
    isStandalone: Boolean(bridge.isNative),
    audioDevices: [],
    currentAudioDevice: 0,
    sampleRates: [44100, 48000],
    currentSampleRate: 48000,
    bufferSizes: [128, 256, 512],
    currentBufferSize: 128,
  };
  let enabledInputs = new Set();
  let midiInitialized = false;
  let boundWebMidiInputs = [];
  const prevOpenAudioMidi = (typeof window !== 'undefined' && window.__ABD_BRIDGE__) ? window.__ABD_BRIDGE__.openAudioMidiSettings : undefined;

  function clearWebMidiListeners() {
    boundWebMidiInputs.forEach((inp) => { try { inp.onmidimessage = null; } catch { /* ignore */ } });
    boundWebMidiInputs = [];
  }

  function preferredMidiOutName() {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem('abdsynths.midiOutPort')) || ''; }
    catch { return ''; }
  }

  async function refreshWebMidi() {
    if (destroyed || typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return;
    try {
      clearWebMidiListeners();
      const access = await navigator.requestMIDIAccess({ sysex: true });
      if (destroyed) return;
      const inputs = Array.from(access.inputs?.values?.() ?? []);
      const outputs = Array.from(access.outputs?.values?.() ?? []);
      if (!midiInitialized && inputs.length > 0) { inputs.forEach((p) => enabledInputs.add(p.name)); midiInitialized = true; }
      inputs.forEach((inp) => {
        inp.onmidimessage = (ev) => {
          if (!enabledInputs.has(inp.name) || !ev?.data?.length) return;
          if (hooks.onMidiIn?.(ev.data, inp) === true) return;
          if (bridge.sendRawMidi) { bridge.sendRawMidi(ev.data); return; }
          const [st, d1 = 0, d2 = 0] = ev.data;
          const cmd = st & 0xf0;
          if (cmd === 0x90 && d2 > 0) bridge.noteOn?.(d1, d2 / 127);
          else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) bridge.noteOff?.(d1);
        };
        boundWebMidiInputs.push(inp);
      });
      const preferredName = preferredMidiOutName();
      const selectedOut = preferredName ? outputs.find((p) => p.name === preferredName) : outputs[0];
      if (selectedOut && !hooks.hasHardwareOut?.()) bridge.setMidiOutPort?.(selectedOut);
      cachedMidi = {
        isStandalone: true,
        inputs: inputs.map((p) => ({ id: p.id || p.name, name: p.name, enabled: enabledInputs.has(p.name) })),
        outputs: outputs.map((p) => ({ id: p.id || p.name, name: p.name, enabled: true })),
      };
    } catch { /* ignore */ }
  }

  const toggleMidiInput = (portId) => {
    const hit = cachedMidi.inputs.find((p) => p.id === portId || p.name === portId);
    if (!hit) return;
    midiInitialized = true;
    if (enabledInputs.has(hit.name)) enabledInputs.delete(hit.name); else enabledInputs.add(hit.name);
    cachedMidi.inputs = cachedMidi.inputs.map((p) => ({ ...p, enabled: enabledInputs.has(p.name) }));
    modal?.render?.();
  };

  const modal = createGlobalSettingsModal({
    id: 'd50-settings-modal',
    initialState: {
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'd50',
    },
    isNative: () => Boolean(bridge.isNative),
    sections: { workingDir: false, banksRoot: true },
    getBanksRootDir: () => storageDriver.getConfig?.(),
    pickBanksRootDir: async () => {
      const res = await storageDriver.pickBanksRootDir?.();
      if (res?.configured && res?.banksRootDir && res?.exists !== false) {
        await bridge.rpc?.('bootstrapWorkspace', {}).catch(() => {});
        await bridge.refreshNativePresets?.().catch(() => {});
      }
      return res;
    },
    getSampleRate: () => cachedAudio.currentSampleRate,
    getAudioConfig: () => ({ ...cachedAudio }),
    getMidiDevices: () => cachedMidi,
    onLocaleChange: (loc) => hooks.onLocaleChange?.(loc),
    onSchemeChange: (sch) => hooks.onSchemeChange?.(sch),
    onThemeFamilyChange: (fam) => hooks.onThemeFamilyChange?.(fam),
    onAudioConfigChange: (cfg = {}) => {
      if (cfg.audioDevice !== undefined) cachedAudio.currentAudioDevice = cfg.audioDevice;
      if (Number.isFinite(cfg.sampleRate)) cachedAudio.currentSampleRate = cfg.sampleRate;
      if (Number.isFinite(cfg.bufferSize)) cachedAudio.currentBufferSize = cfg.bufferSize;
      void bridge.setAudioMidiSettings?.({
        audioDeviceIndex: Number(cachedAudio.currentAudioDevice) || 0,
        audioDevice: cachedAudio.currentAudioDevice,
        sampleRate: cachedAudio.currentSampleRate,
        bufferSize: cachedAudio.currentBufferSize,
        enabledMidiInputs: Array.from(enabledInputs),
      });
      modal.render?.();
    },
    onSelectMidiInput: toggleMidiInput,
    onRefreshMidi: () => { void refreshWebMidi().then(() => modal.render?.()); },
  });

  async function open() {
    if (destroyed || modal.getDialogShell?.()?.isOpen?.()) return;
    const dev = await bridge.getAudioMidiDevices?.().catch(() => null);
    if (dev && !destroyed) {
      cachedAudio = { ...cachedAudio, ...dev, isStandalone: dev.isStandalone !== false };
    }
    if (!bridge.isNative || cachedMidi.inputs.length === 0) await refreshWebMidi();
    if (destroyed) return;
    modal.syncFromHost?.({
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'd50',
    });
    modal.open();
  }

  if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
    window.__ABD_BRIDGE__.openAudioMidiSettings = () => { void open(); };
    document.getElementById('abd-standalone-am-btn')?.remove();
  }

  return {
    open,
    refreshMidi: refreshWebMidi,
    toggleMidiInput,
    sync: (p) => { if (!destroyed) modal.syncFromHost?.(p); },
    reset: () => {
      enabledInputs.clear(); midiInitialized = false;
      cachedMidi = { ...cachedMidi, inputs: cachedMidi.inputs.map((p) => ({ ...p, enabled: false })) };
      void refreshWebMidi();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearWebMidiListeners();
      if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
        if (prevOpenAudioMidi !== undefined) window.__ABD_BRIDGE__.openAudioMidiSettings = prevOpenAudioMidi;
        else delete window.__ABD_BRIDGE__.openAudioMidiSettings;
      }
      modal.destroy?.();
    },
  };
}

export function attachD50FileDrop(targetEl, bridge, notices) {
  if (!targetEl) return () => {};
  const handleFile = async (file) => {
    const name = String(file?.name || '').toLowerCase();
    const buf = new Uint8Array(await file.arrayBuffer());
    let ok = false;
    if (name.endsWith('.abdbank')) {
      ok = await Promise.resolve(bridge.mountBankFromMemory?.(buf)).catch(() => false);
    } else {
      const patches = await Promise.resolve(bridge.importSyxBuffer?.(buf)).catch(() => []);
      ok = Boolean(patches?.length);
    }
    notices?.show?.(t(ok ? 'modals.dropOk' : 'modals.dropErr'), ok ? 'success' : 'warning');
    return ok;
  };
  const router = createFileDropRouter(targetEl, {
    routes: [{ id: 'd50-file', extensions: ['.syx', '.d50', '.bin', '.abdbank'], handle: handleFile }],
  });
  return () => router?.destroy?.();
}
