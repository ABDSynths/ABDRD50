import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { THEME_FAMILIES } from '@abdsynths/shared/components';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { mountStandaloneD50 } from '../WebUI/src/main.js';

describe('ABDRD50 Accessibility, Themes (L/D) and Lifecycle', () => {
  let root;
  let bridge;
  let app;

  beforeEach(async () => {
    root = document.createElement('div');
    document.body.appendChild(root);
    bridge = createD50Bridge({ autoStart: false });
    app = await mountStandaloneD50(root, { bridge, locale: 'es', initialPolarity: 'dark' });
  });

  afterEach(() => {
    try { app?.destroy?.(); } catch { /* already destroyed */ }
    try { bridge?.destroy?.(); } catch { /* already destroyed */ }
    app?.destroy?.();
    root?.remove();
    app = null;
    bridge = null;
    root = null;
  });

  it('mounts SynthNavBar, TopLcdBar, La50EnginePanel, and Keyboard with ARIA roles and cleans up', () => {
    expect(app).not.toBeNull();
    expect(root.querySelector('[role="menubar"]')).not.toBeNull();
    expect(root.querySelector('[aria-live="polite"]')).not.toBeNull();
    const routeGroup = root.querySelector('.d50-route-group');
    expect(routeGroup).not.toBeNull();
    expect(routeGroup.getAttribute('aria-label')).toBe('Ruta MIDI');

    bridge.setParam('u.p1.tvfCutoff', 77);
    expect(bridge.getParam('u.p1.tvfCutoff')).toBe(77);

    app.destroy();
    bridge.destroy();
    root.remove();
    expect(root.children.length).toBe(0);
    app = null;
    bridge = null;
    root = null;
  });

  it('updates Upper/Lower balance from the Vector Joystick', () => {
    const vecTab = root.querySelector('[data-tab-id="vector"]');
    expect(vecTab).not.toBeNull();
    vecTab.click();
    expect(root.querySelector('.abd-trajectory-stick.is-nuke-orb')).not.toBeNull();
    app.panel.vectorView.stick.setPosition(0, 0.8, 0.25, true);
    expect(bridge.getParam('upperBalance')).toBe(80);
    expect(bridge.getParam('u.balance')).toBe(25);
  });

  it('cycles every theme family and polarity', () => {
    expect(THEME_FAMILIES.some((f) => f.family === 'd50')).toBe(true);
    for (const fam of THEME_FAMILIES) {
      app.shell.navBar.options.onAction?.('setThemeFamily', fam.family);
      expect(document.body.getAttribute('data-theme')).toBe(fam.darkId);
      app.shell.navBar.options.onAction?.('togglePolarity');
      expect(document.body.getAttribute('data-theme')).toBe(fam.lightId);
      app.shell.navBar.options.onAction?.('togglePolarity');
    }
  });

  it('handles undo and redo menu actions', () => {
    bridge.setParam('u.p1.tvfCutoff', 77);
    app.shell.navBar.options.onAction?.('undo');
    app.shell.navBar.options.onAction?.('redo');
    expect(bridge.getParam('u.p1.tvfCutoff')).toBe(77);
  });
});
