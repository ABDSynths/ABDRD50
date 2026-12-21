/**
 * ABDRD50 -- ui/midiLearnStorage.js
 * Clave de almacenamiento por perfil de controlador: cada controlador conserva
 * su propio mapa de asignaciones MIDI Learn.
 */
export const MIDI_LEARN_STORAGE_PREFIX = 'abdrd50.midiLearn.';
export const DEFAULT_CONTROLLER_PROFILE = 'Generic';

/** Limpia un nombre de perfil para usarlo como sufijo de clave localStorage. */
export function midiLearnProfileSlug(profileName) {
  return String(profileName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Clave de almacenamiento del mapa de un perfil de controlador. */
export function midiLearnStorageKey(profileName) {
  return `${MIDI_LEARN_STORAGE_PREFIX}${midiLearnProfileSlug(profileName) || midiLearnProfileSlug(DEFAULT_CONTROLLER_PROFILE)}`;
}
