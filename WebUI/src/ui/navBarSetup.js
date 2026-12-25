import {
  buildCanonicalSynthMenus,
  createCanonicalSynthHud,
} from '@abdsynths/shared/components';
import { EN, ES, getLocale, t } from '../i18n/index.js';

const readKey = (dict, key) => key.split('.').reduce((cur, part) => cur?.[part], dict);

export function buildD50NavMenus({ bulkEnabled = false } = {}) {
  const pair = (key) => ({ label: t(key), labelEs: readKey(ES, key), labelEn: readKey(EN, key) });
  const labelMap = {
    menuFile: pair('navbar.menuFile'), menuEdit: pair('navbar.menuEdit'), menuTools: pair('navbar.menuTools'),
    initPatch: pair('navbar.initPatch'), importMenu: pair('navbar.importMenu'), importSyx: pair('navbar.importSyx'),
    exportMenu: pair('navbar.exportMenu'), exportSyx: pair('navbar.exportSyx'), exportBankSyx: pair('navbar.exportBankSyx'),
    bankManager: pair('navbar.bankManager'), workspaceBackup: pair('navbar.workspaceBackup'), factoryReset: pair('navbar.factoryReset'),
    undo: pair('navbar.undo'), redo: pair('navbar.redo'), compare: pair('navbar.compare'),
    randomize: pair('navbar.randomize'), midiLearn: pair('navbar.midiLearn'), panic: pair('navbar.panic'),
    arpeggiator: pair('navbar.arpeggiator'), chordMemory: pair('navbar.chordMemory'), pianoRoll: pair('navbar.pianoRoll'),
    mpcPads: pair('navbar.mpcPads'), midiEffects: pair('navbar.midiEffects'), fxTopology: pair('navbar.fxTopology'),
    diagnosticProbe: pair('navbar.diagnosticProbe'), sysexInspector: pair('navbar.sysexInspector'),
    midiMonitor: pair('navbar.midiMonitor'), perfDeck: pair('navbar.perfDeck'), audioMidiSettings: pair('navbar.audioMidiSettings'),
  };
  const menus = buildCanonicalSynthMenus({
    productName: 'D-50',
    deviceLabel: 'D-50',
    locale: getLocale?.() || 'es',
    aboutLabel: readKey(EN, 'navbar.aboutTitle'),
    aboutLabelEs: readKey(ES, 'navbar.aboutTitle'),
    bulkEnabled,
    file: { importSyxLabel: labelMap.importSyx, exportSyxLabel: labelMap.exportSyx, exportBankSyxLabel: labelMap.exportBankSyx },
    deviceModes: [
      { ...pair('modals.sendDt1'), action: 'sendD50Dt1' },
      { ...pair('navbar.requestD50Rq1'), action: 'requestD50Rq1' },
    ],
    tools: {
      arpeggiator: true, chordMemory: true, pianoRoll: true, mpcPads: true, midiEffects: true,
      fxTopology: true, diagnosticProbe: true, sysexInspector: true, midiMonitor: true, perfDeck: true,
    },
  });
  for (const menu of menus) {
    for (const item of menu.items || []) {
      if (item.action && labelMap[item.action]) Object.assign(item, labelMap[item.action]);
    }
  }
  return menus;
}

export function createNavRightHud(polarity, locale, cb = {}) {
  return createCanonicalSynthHud({
    polarity, locale, deviceShortName: 'D-50', maxVoices: 16,
    classPrefix: 'd50', showMidiButton: true, callbacks: cb,
  });
}
