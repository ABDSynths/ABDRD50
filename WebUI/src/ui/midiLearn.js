/**
 * ABDRD50 -- ui/midiLearn.js
 * Thin Zero-Fork wrapper over @abdsynths/shared createStandaloneMidiLearn.
 */
import { createStandaloneMidiLearn } from '@abdsynths/shared/components/midiLearn.js';
import {
  midiLearnStorageKey as sharedStorageKey,
  midiMessageToLearnInput,
  paramValueFromNorm as sharedParamValueFromNorm,
} from '@abdsynths/shared/components/MidiLearn/standaloneMidiLearnHelpers.js';
import { PARAMETERS_SPEC } from '../contracts/registry.gen.js';

export const MIDI_LEARN_STORAGE_PREFIX = 'abdrd50.midiLearn.';
const SPECS = PARAMETERS_SPEC.parameters;
const SPEC_BY_KEY = new Map(SPECS.map((s) => [s.id, s]));
const KEY_TO_INDEX = new Map();

export function d50BridgeKeyFor(key) {
  const spec = typeof key === 'string' ? SPEC_BY_KEY.get(key) : key;
  if (spec?.id) return /^[ul]_/.test(spec.id) ? spec.id.replace(/_/g, '.') : spec.id;
  return String(key || '');
}

SPECS.forEach((spec, index) => {
  KEY_TO_INDEX.set(spec.id, index);
  KEY_TO_INDEX.set(d50BridgeKeyFor(spec), index);
});

export const midiLearnStorageKey = (profileName) => sharedStorageKey(MIDI_LEARN_STORAGE_PREFIX, profileName);
export const getParamSpec = (key) => (typeof key === 'string' ? SPEC_BY_KEY.get(key) : key);
export const paramValueFromNorm = (spec, norm) => sharedParamValueFromNorm(spec, norm, { round: true });
export { midiMessageToLearnInput };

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

export function createD50MidiLearn(bridge, options = {}) {
  return createStandaloneMidiLearn(bridge, {
    ...options,
    parameters: SPECS,
    synthName: options.synthName || 'ABDRD50',
    storagePrefix: MIDI_LEARN_STORAGE_PREFIX,
    bridgeKeyFor: d50BridgeKeyFor,
    roundValues: true,
  });
}
