import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STORAGE_KEY } from '@abdsynths/shared/i18n';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { mountStandaloneD50 } from '../WebUI/src/main.js';

async function waitFor(check, tries = 80) {
  for (let i = 0; i < tries; ++i) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return false;
}

const key = (opts) => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...opts });

describe('ABDRD50 standalone UI flows', () => {
  let root = null;
  let app = null;

  afterEach(() => {
    try { app?.destroy?.(); } catch { /* ignore */ }
    root?.remove();
    root = null;
    app = null;
    localStorage.clear();
  });

  async function mount() {
    root = document.createElement('div');
    document.body.appendChild(root);
    const bridge = createD50Bridge({ autoStart: false });
    app = await mountStandaloneD50(root, { bridge, locale: 'es', initialPolarity: 'dark' });
    expect(app).not.toBeNull();
    return app;
  }

  it('undoes and redoes with HUD buttons and keyboard shortcuts', async () => {
    await mount();
    const bridge = app.bridge;
    const initial = bridge.getParam('u.p1.tvfCutoff');
    bridge.setParam('u.p1.tvfCutoff', 77);
    const undoBtn = root.querySelector('[data-el="undo-btn"]');
    const redoBtn = root.querySelector('[data-el="redo-btn"]');
    expect(undoBtn.disabled).toBe(false);
    expect(redoBtn.disabled).toBe(true);

    undoBtn.click();
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === initial)).toBe(true);
    expect(redoBtn.disabled).toBe(false);

    redoBtn.click();
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === 77)).toBe(true);

    document.body.dispatchEvent(key({ key: 'z', ctrlKey: true }));
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === initial)).toBe(true);
    document.body.dispatchEvent(key({ key: 'y', ctrlKey: true }));
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === 77)).toBe(true);
    document.body.dispatchEvent(key({ key: 'z', ctrlKey: true }));
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === initial)).toBe(true);
    document.body.dispatchEvent(key({ key: 'z', ctrlKey: true, shiftKey: true }));
    expect(await waitFor(() => bridge.getParam('u.p1.tvfCutoff') === 77)).toBe(true);
  });

  it('imports a dropped .abdbank through the mounted app without touching SysEx import', async () => {
    await mount();
    const mountSpy = vi.spyOn(app.bridge, 'mountBankFromMemory').mockResolvedValue(true);
    const syxSpy = vi.spyOn(app.bridge, 'importSyxBuffer');
    const file = {
      name: 'Roland_D50.abdbank',
      size: 4,
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    };
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { files: [file] } });
    app.shell.bodyEl.dispatchEvent(ev);
    expect(await waitFor(() => mountSpy.mock.calls.length === 1)).toBe(true);
    expect(Array.from(mountSpy.mock.calls[0][0])).toEqual([1, 2, 3, 4]);
    expect(syxSpy).not.toHaveBeenCalled();
  });

  it('resets theme, locale, preset and history, and logs notes in MIDI Monitor', async () => {
    await mount();
    const bridge = app.bridge;
    localStorage.setItem('abdrd50.themeFamily', 'jv');
    localStorage.setItem('abdrd50.polarity', 'light');
    localStorage.setItem(DEFAULT_STORAGE_KEY, 'en');
    app.shell.navBar.options.onAction('switchLocale', 'en');
    expect(document.documentElement.lang).toBe('en');
    await bridge.loadFactoryPreset(3);
    expect(bridge.getPresetIndex()).toBe(3);
    const undoBtn = root.querySelector('[data-el="undo-btn"]');
    expect(undoBtn.disabled).toBe(false);

    app.shell.navBar.options.onAction('factoryReset');
    expect(await waitFor(() => bridge.getPresetIndex() === 0 && undoBtn.disabled)).toBe(true);
    expect(localStorage.getItem('abdrd50.themeFamily')).not.toBe('jv');
    expect(localStorage.getItem('abdrd50.polarity')).not.toBe('light');
    expect(document.documentElement.lang).toBe('es');
    expect(app.shell.themeFamily).toBe('d50');

    app.shell.navBar.options.onAction('openMidiMonitor');
    const dlg = document.querySelector('#d50-midi-monitor');
    expect(dlg).not.toBeNull();
    bridge.noteOn(60, 0.8);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const list = dlg.querySelector('[data-mmon-list]');
    expect(list.innerHTML.length).toBeGreaterThan(0);
    expect(list.textContent.length).toBeGreaterThan(0);
    bridge.noteOff(60);
  });
});
