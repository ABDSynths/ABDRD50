export function randomizeD50Patch(bridge, displayBus) {
  if (!bridge?.setParam) return;
  const rInt = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
  const updates = {
    'u.p1.tvfCutoff': rInt(24, 92),
    'u.p1.tvfResonance': rInt(0, 22),
    'u.p1.tvaEnv.t0': rInt(0, 45),
    'u.p1.tvaEnv.t4': rInt(15, 78),
    'u.chorusBalance': rInt(15, 75),
    reverbBalance: rInt(15, 65),
    upperBalance: rInt(25, 75),
  };
  for (const [k, v] of Object.entries(updates)) bridge.setParam(k, v);
  displayBus?.showAction?.('RANDOMIZE', 'LA-50 PATCH');
}

export function createD50CompareController(bridge, displayBus) {
  let activeSlot = 'A';
  let backupState = null;

  return {
    toggle(btnEl) {
      if (!bridge?.getStateJson || !bridge?.setStateJson) return;
      if (activeSlot === 'A') {
        backupState = bridge.getStateJson();
        activeSlot = 'B';
        displayBus?.showAction?.('COMPARE', 'SLOT B (EDIT)');
      } else {
        const cur = bridge.getStateJson();
        if (backupState) void bridge.setStateJson(backupState);
        backupState = cur;
        activeSlot = 'A';
        displayBus?.showAction?.('COMPARE', 'SLOT A (REF)');
      }
      btnEl?.setAttribute('aria-pressed', String(activeSlot === 'B'));
    },
  };
}
