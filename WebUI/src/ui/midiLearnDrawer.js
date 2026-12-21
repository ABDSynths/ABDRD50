/**
 * ABDRD50 -- ui/midiLearnDrawer.js
 * Creación y control del cajón (drawer) de MIDI Learn sobre el DOM, con barra
 * para cambiar de perfil de controlador.
 */
import { createMidiLearnDrawerContent } from '@abdsynths/shared/components/midiLearn.js';

function profileBarTexts(locale) {
  return locale === 'es'
    ? { label: 'Perfil de controlador', apply: 'Aplicar', hint: 'Mapa guardado por perfil' }
    : { label: 'Controller profile', apply: 'Apply', hint: 'Map saved per profile' };
}

/** Crea (o reusa) el overlay del cajón y lo abre opcionalmente enfocando un parámetro. */
export function createMidiLearnDrawer(doc, {
  store, parameters, synthName, getLocale, getProfile, onProfileChange, onClose,
}) {
  let overlay = null;
  let drawerEl = null;

  function isOpen() {
    return Boolean(overlay && overlay.style.display !== 'none');
  }

  function closeDrawer() {
    if (!doc || !overlay) return;
    drawerEl?._destroyMidiLearnDrawer?.();
    overlay.innerHTML = '';
    overlay.style.display = 'none';
    drawerEl = null;
    doc.removeEventListener('keydown', onKeyDown, true);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      closeDrawer();
    }
  }

  function buildProfileBar() {
    const locale = getLocale?.() || 'es';
    const txt = profileBarTexts(locale);
    const bar = doc.createElement('div');
    bar.className = 'abd-midi-profile-bar';
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:0 4px 10px;flex-wrap:wrap;';
    const label = doc.createElement('label');
    label.className = 'hud-label';
    label.textContent = `${txt.label}:`;
    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'abd-select__field';
    input.setAttribute('data-ml-profile-input', '');
    input.setAttribute('aria-label', txt.label);
    input.value = getProfile?.() || '';
    input.style.cssText = 'min-width:180px;';
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-xs btn-outline';
    btn.setAttribute('data-ml-profile-apply', '');
    btn.textContent = txt.apply;
    const hint = doc.createElement('span');
    hint.className = 'hud-label';
    hint.style.opacity = '0.75';
    hint.textContent = txt.hint;
    const apply = () => {
      const name = input.value.trim();
      if (!name) return;
      onProfileChange?.(name);
      input.value = getProfile?.() || name;
    };
    btn.addEventListener('click', apply);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); apply(); }
    });
    bar.append(label, input, btn, hint);
    return bar;
  }

  function openDrawer(focusParamIndex = -1) {
    if (!doc || !doc.body) return;
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.className = 'abd-midi-drawer-overlay';
      overlay.style.cssText = [
        'position:fixed', 'inset:0', 'z-index:9000', 'display:none', 'padding:24px',
        'background:var(--color-overlay, rgba(4, 6, 10, 0.72))', 'align-items:center', 'justify-content:center',
      ].join(';');
      doc.body.appendChild(overlay);
    }
    overlay.innerHTML = '';
    const panel = doc.createElement('div');
    panel.className = 'synth-panel-card abd-midi-drawer__panel';
    panel.style.cssText = [
      'display:flex', 'flex-direction:column', 'width:min(1180px, 100%)', 'height:100%',
      'padding:12px', 'overflow:hidden', 'background:var(--color-bg-panel, var(--color-bg, transparent))',
      'border:1px solid var(--color-border, transparent)', 'border-radius:10px',
    ].join(';');
    panel.appendChild(buildProfileBar());
    drawerEl = createMidiLearnDrawerContent({
      store,
      parameters,
      focusParamIndex,
      synthName,
      locale: getLocale?.() || 'es',
      onClose: closeDrawer,
    });
    panel.appendChild(drawerEl);
    overlay.appendChild(panel);
    overlay.style.display = 'flex';
    doc.addEventListener('keydown', onKeyDown, true);
  }

  function toggleDrawer() {
    if (isOpen()) closeDrawer();
    else openDrawer();
  }

  function destroy() {
    closeDrawer();
    overlay?.remove?.();
    overlay = null;
  }

  return { openDrawer, closeDrawer, toggleDrawer, isOpen, destroy };
}

/**
 * Re-raise un clic contextual sobre un control SVG hacia el propio elemento
 * HTMLElement, para que el menú compartido encuentre el target.
 */
export function onContextMenuCapture(e, doc) {
  const target = e.target;
  if (!target || typeof HTMLElement === 'undefined' || target instanceof HTMLElement) return;
  const node = target.closest?.('[data-param-index], [data-param-x], [data-midi-learn-index]');
  if (!node || !(node instanceof HTMLElement)) return;
  e.preventDefault();
  e.stopPropagation();
  node.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2, clientX: e.clientX, clientY: e.clientY,
  }));
}
