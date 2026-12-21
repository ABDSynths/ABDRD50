/**
 * ABDRD50 -- ui/midiLearnParams.js
 * Helpers de parámetros para MIDI Learn: lista de controles del registro D-50,
 * valor desde normalizado y anotación de índices en el DOM.
 */
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';

const SPECS = PARAMETERS_SPEC.parameters;
const KEY_TO_INDEX = new Map();
const SPEC_BY_KEY = new Map();

/** Clave que usa el bridge: los ids u_/l_ se convierten a notación con puntos. */
export function d50BridgeKeyFor(key) {
  const spec = typeof key === 'string' ? SPEC_BY_KEY.get(key) : key;
  if (spec?.id) return /^[ul]_/.test(spec.id) ? spec.id.replace(/_/g, '.') : spec.id;
  return String(key || '');
}

SPECS.forEach((spec, index) => {
  KEY_TO_INDEX.set(spec.id, index);
  KEY_TO_INDEX.set(d50BridgeKeyFor(spec), index);
  SPEC_BY_KEY.set(spec.id, spec);
});

/** Parameter list for the drawer table, in the order of the shared registry. */
export function midiLearnParameters() {
  return SPECS.map((spec, index) => ({
    index,
    key: spec.id,
    name: spec.name || spec.id,
    group: spec.group || '',
  }));
}

/** Raw parameter value for a normalized 0..1 controller value. */
export function paramValueFromNorm(spec, norm) {
  if (!spec) return 0;
  const lo = Number(spec.min ?? 0);
  const hi = Number(spec.max ?? 127);
  const n = Math.min(1, Math.max(0, Number(norm) || 0));
  return Math.max(lo, Math.min(hi, Math.round(lo + n * (hi - lo))));
}

/** Metadata for the shared MIDI Learn UI and context menus. */
export function getParamMeta(index) {
  const spec = SPECS[index];
  return spec
    ? { name: spec.name || spec.id, group: spec.group || '', key: spec.id, min: spec.min, max: spec.max }
    : { name: `Param ${index}`, group: '', key: `param_${index}` };
}

/** Lookup de spec por clave de contrato. */
export function getParamSpec(key) {
  return typeof key === 'string' ? SPEC_BY_KEY.get(key) : key;
}

/** Gives each synth control a `data-param-index` for the shared MIDI Learn UI. */
export function annotateParamIndexes(root) {
  if (!root?.querySelectorAll) return 0;
  let count = 0;
  for (const el of root.querySelectorAll('[data-param-id]')) {
    const attr = el.getAttribute('data-param-id');
    const index = KEY_TO_INDEX.get(attr) ?? KEY_TO_INDEX.get(attr?.replace(/\./g, '_'));
    if (index === undefined) continue;
    if (el.getAttribute('data-param-index') !== String(index)) {
      el.setAttribute('data-param-index', String(index));
      count += 1;
    }
  }
  return count;
}
