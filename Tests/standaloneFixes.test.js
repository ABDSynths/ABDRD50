import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { mountStandaloneD50 } from '../WebUI/src/main.js';
import { attachD50FileDrop } from '../WebUI/src/ui/settingsWiring.js';
import { initI18n } from '../WebUI/src/i18n/index.js';

const hw = vi.hoisted(() => ({
  listeners: new Set(),
  state: { connected: false, scanning: false, displayName: 'D-50', portName: '', deviceId: 0, outPortIndex: 0 },
  emit: null,
}));

vi.mock('../WebUI/src/bridge/d50HardwareDiscovery.js', () => ({
  createD50HardwareDiscovery: () => ({
    scan: async () => ({ ...hw.state }),
    requestPatchDump: () => new Uint8Array(),
    getStatus: () => ({ ...hw.state }),
    onStatus: (cb) => {
      hw.listeners.add(cb);
      cb({ ...hw.state });
      return () => hw.listeners.delete(cb);
    },
    destroy: () => hw.listeners.clear(),
  }),
}));

function findAction(menus, action) {
  for (const menu of menus || []) {
    for (const item of menu.items || []) {
      if (item.action === action) return item;
      const nested = findAction([{ items: item.submenu || [] }], action);
      if (nested) return nested;
    }
  }
  return null;
}

async function waitFor(check) {
  for (let i = 0; i < 50; ++i) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe('ABDRD50 standalone regressions', () => {
  let root = null;
  let bridge = null;
  let app = null;

  afterEach(() => {
    try { app?.destroy?.(); } catch { /* ignore */ }
    try { bridge?.destroy?.(); } catch { /* ignore */ }
    root?.remove();
    root = null;
    bridge = null;
    app = null;
  });

  it('keeps bulkEnabled after changing language with hardware connected', async () => {
    hw.listeners.clear();
    hw.state = { connected: false, scanning: false, displayName: 'D-50', portName: '', deviceId: 0, outPortIndex: 0 };
    hw.emit = (st) => {
      hw.state = { ...hw.state, ...st };
      [...hw.listeners].forEach((cb) => cb({ ...hw.state }));
    };
    root = document.createElement('div');
    document.body.appendChild(root);
    bridge = createD50Bridge({ autoStart: false });
    app = await mountStandaloneD50(root, { bridge, locale: 'es', initialPolarity: 'dark' });
    expect(app).not.toBeNull();
    expect(findAction(app.shell.navBar.options.menus, 'sendBulkDump').disabled).toBe(true);

    hw.emit({ connected: true, portName: 'D-50', outPortIndex: 1 });
    await Promise.resolve();
    expect(findAction(app.shell.navBar.options.menus, 'sendBulkDump').disabled).toBe(false);

    app.shell.navBar.options.onAction?.('switchLocale', 'en');
    expect(findAction(app.shell.navBar.options.menus, 'sendBulkDump').disabled).toBe(false);
    expect(app.shell.navBar.options.menus[0].name).toBe('File');

    app.shell.navBar.options.onAction?.('switchLocale', 'es');
    expect(findAction(app.shell.navBar.options.menus, 'sendBulkDump').disabled).toBe(false);
    expect(app.shell.navBar.options.menus[0].name).toBe('Archivo');
  });

  it('drops .abdbank files into mountBankFromMemory instead of importSyxBuffer', async () => {
    initI18n('es');
    const target = document.createElement('div');
    const notices = { show: vi.fn() };
    const fakeBridge = {
      mountBankFromMemory: vi.fn(async () => true),
      importSyxBuffer: vi.fn(async () => []),
    };
    const destroy = attachD50FileDrop(target, fakeBridge, notices);
    const file = {
      name: 'Roland_D50.abdbank',
      size: 4,
      arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    };
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { files: [file] } });
    target.dispatchEvent(ev);
    await waitFor(() => notices.show.mock.calls.length > 0);

    expect(fakeBridge.mountBankFromMemory).toHaveBeenCalledTimes(1);
    expect(Array.from(fakeBridge.mountBankFromMemory.mock.calls[0][0])).toEqual([1, 2, 3, 4]);
    expect(fakeBridge.importSyxBuffer).not.toHaveBeenCalled();
    expect(notices.show).toHaveBeenCalledWith('Patch o banco D-50 SysEx importado.', 'success');
    destroy();
  });
});
