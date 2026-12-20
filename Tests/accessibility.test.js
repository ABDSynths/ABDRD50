import { describe, expect, it } from 'vitest';
import { THEME_FAMILIES } from '@abdsynths/shared/components';
import { createD50Bridge } from '../WebUI/src/bridge/d50Bridge.js';
import { mountStandaloneD50 } from '../WebUI/src/main.js';

describe('ABDRD50 Accessibility, Themes (L/D) and Lifecycle', () => {
  it('mounts SynthNavBar, TopLcdBar, La50EnginePanel, and Keyboard with ARIA roles and cleans up', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const bridge = createD50Bridge({ autoStart: false });
    const app = await mountStandaloneD50(root, { bridge, locale: 'es', initialPolarity: 'dark' });
    expect(app).not.toBeNull();

    const menubar = root.querySelector('[role="menubar"]');
    expect(menubar).not.toBeNull();
    const lcd = root.querySelector('[aria-live="polite"]');
    expect(lcd).not.toBeNull();
    const routeGroup = root.querySelector('[role="group"][aria-label="MIDI Route"]');
    expect(routeGroup).not.toBeNull();

    // Verify Nuke 2D Vector Joystick mounts and updates Upper/Lower + P1/P2 balance
    const vecTab = root.querySelector('[data-tab-id="vector"]');
    expect(vecTab).not.toBeNull();
    vecTab.click();
    expect(root.querySelector('.abd-trajectory-stick.is-nuke-orb')).not.toBeNull();
    app.panel.vectorView.stick.setPosition(0, 0.8, 0.25, true);
    expect(bridge.getParam('upperBalance')).toBe(80);
    expect(bridge.getParam('u.balance')).toBe(25);

    expect(THEME_FAMILIES.some((f) => f.family === 'd50')).toBe(true);
    for (const fam of THEME_FAMILIES) {
      app.shell.navBar.options.onAction?.('setThemeFamily', fam.family);
      expect(document.body.getAttribute('data-theme')).toBe(fam.darkId);
      app.shell.navBar.options.onAction?.('togglePolarity');
      expect(document.body.getAttribute('data-theme')).toBe(fam.lightId);
      app.shell.navBar.options.onAction?.('togglePolarity');
    }

    bridge.setParam('u.p1.tvfCutoff', 77);
    expect(bridge.getParam('u.p1.tvfCutoff')).toBe(77);
    app.shell.navBar.options.onAction?.('undo');
    app.shell.navBar.options.onAction?.('redo');

    app.destroy();
    bridge.destroy();
    root.remove();
    expect(root.children.length).toBe(0);
  });
});
