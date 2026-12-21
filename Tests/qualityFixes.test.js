import { afterEach, describe, expect, it, vi } from 'vitest';
import { createD50MenuActionHandler } from '../WebUI/src/ui/menuActions.js';
import { initI18n } from '../WebUI/src/i18n/index.js';

const originalCreateElement = document.createElement.bind(document);

afterEach(() => {
  document.createElement = originalCreateElement;
});

function makeHandler(bridge, notices) {
  return createD50MenuActionHandler({
    bridge,
    getPanel: () => null,
    getTopLcd: () => null,
    getCompareBtn: () => null,
    getNotices: () => notices,
  });
}

describe('ABDRD50 quality fixes', () => {
  it('shows a warning notice when .syx import fails', async () => {
    initI18n('es');
    const show = vi.fn();
    const notices = { show };
    const bridge = { importSyxBuffer: vi.fn().mockRejectedValue(new Error('bad syx')) };
    let inputEl = null;
    document.createElement = (tag) => {
      const el = originalCreateElement(tag);
      if (String(tag).toLowerCase() === 'input') inputEl = el;
      return el;
    };
    const handle = makeHandler(bridge, notices);
    handle('importSyx');
    expect(inputEl).not.toBeNull();
    Object.defineProperty(inputEl, 'files', {
      configurable: true,
      value: [{ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }],
    });
    inputEl.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.importSyxBuffer).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('Archivo D-50 no compatible o inválido.', 'warning');
  });

  it('shows a warning notice when .syx import returns no patches', async () => {
    initI18n('en');
    const show = vi.fn();
    const notices = { show };
    const bridge = { importSyxBuffer: vi.fn().mockResolvedValue([]) };
    let inputEl = null;
    document.createElement = (tag) => {
      const el = originalCreateElement(tag);
      if (String(tag).toLowerCase() === 'input') inputEl = el;
      return el;
    };
    const handle = makeHandler(bridge, notices);
    handle('importSyx');
    Object.defineProperty(inputEl, 'files', {
      configurable: true,
      value: [{ arrayBuffer: async () => new Uint8Array([1]).buffer }],
    });
    inputEl.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(show).toHaveBeenCalledWith('Unsupported or invalid D-50 file.', 'warning');
  });
});
