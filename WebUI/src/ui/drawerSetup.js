import { createBlockDrawer, registerUnitOverride } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';

export const D50_STANDALONE_UNIT_ID = 'abdrd50_standalone';

registerUnitOverride(D50_STANDALONE_UNIT_ID, {
  skin: 'pg1000',
  expandMode: 'drawer',
  instanceLayout: 'switcher',
  controlMap: { continuous: 'fader', choice: 'segmented', discrete: 'segmented', select: 'segmented' },
  expandedControlMap: { continuous: 'fader', choice: 'segmented', discrete: 'segmented', select: 'segmented' },
  knobSizes: { xs: 26, sm: 30, md: 38, lg: 46 },
  faderSizes: { sm: 54, md: 64, lg: 86 },
});

export function createD50BlockDrawer(bridge, getLocale = () => 'es', onParamChange = null) {
  return createBlockDrawer({
    id: 'd50-block-drawer',
    unitId: D50_STANDALONE_UNIT_ID,
    side: 'right',
    surfaceClass: 'abd-kit-surface--framed abd-theme-bg abd-theme-bg--metallic',
    bridge,
    getLocale,
    t,
    onParamChange,
  });
}
