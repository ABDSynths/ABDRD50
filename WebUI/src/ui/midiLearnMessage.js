/**
 * ABDRD50 -- ui/midiLearnMessage.js
 * Lectura de un mensaje MIDI crudo y conversión a entrada del store de MIDI Learn.
 * Los NRPN y el router de contrato se quedan fuera: aquí solo se clasifican CC,
 * aftertouch y pitch bend.
 */
import { MIDI_SOURCE_TYPES } from '@abdsynths/shared/components/midiLearn.js';

/** Reads one MIDI message and sends it to the MIDI Learn store. */
export function midiMessageToLearnInput(data) {
  if (!data || data.length < 2) return null;
  const status = data[0] & 0xf0;
  const channel = (data[0] & 0x0f) + 1;
  if (status === 0xb0) {
    const number = data[1] & 0x7f;
    const rawValue = (data[2] ?? 0) & 0x7f;
    // NRPN data entry and the NRPN selectors stay with the contract router.
    if (number === 6 || number === 38 || number === 98 || number === 99 || number === 100 || number === 101) return null;
    return { sourceType: MIDI_SOURCE_TYPES.CC, channel, number, rawValue };
  }
  if (status === 0xd0) {
    return { sourceType: MIDI_SOURCE_TYPES.AFTERTOUCH, channel, number: 0, rawValue: data[1] & 0x7f };
  }
  if (status === 0xe0 && data.length >= 3) {
    const raw14 = (((data[2] & 0x7f) << 7) | (data[1] & 0x7f)) - 8192;
    const norm = Math.min(1, Math.max(0, (raw14 / 8192 + 1) / 2));
    return { sourceType: MIDI_SOURCE_TYPES.PITCH_BEND, channel, number: 0, rawValue: Math.round(norm * 127), normalizedValue: norm };
  }
  return null;
}
