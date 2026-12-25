import { createKeyboard } from '@abdsynths/midi-keyb';
import { mountCanonicalKeyboard } from '@abdsynths/shared/standalone-host';
import { LA50_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { D50_STANDALONE_UNIT_ID } from './drawerSetup.js';

export function mountStandaloneKeyboard(keyboardEl, bridge, options = {}) {
  return mountCanonicalKeyboard(keyboardEl, bridge, {
    unitId: D50_STANDALONE_UNIT_ID,
    locale: options.locale,
    footerClass: 'd50-keyboard-footer',
    enableHold: true,
    enableRetrig: true,
    createKeyboardFn: (opts) => createKeyboard(opts),
    tuneSpec: { ...LA50_PARAM_SPECS.masterFine, key: 'u.masterFine' },
    panSpec: { ...LA50_PARAM_SPECS.upperBalance, key: 'upperBalance' },
    volumeSpec: { ...LA50_PARAM_SPECS.totalVolume, key: 'totalVolume' },
    onNoteInput: options.onNoteInput,
  });
}
