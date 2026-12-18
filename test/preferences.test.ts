import {
  autoLockLabel,
  DEFAULT_AUTO_LOCK_MINUTES,
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
} from '../src/lib/preferences';

describe('preferencias de bloqueo automático', () => {
  it('usa 6 horas por defecto y persiste la elección', async () => {
    expect(DEFAULT_AUTO_LOCK_MINUTES).toBe(360);

    const initial = await loadPreferences();
    expect(initial.autoLockMinutes).toBe(360);

    await savePreferences({ ...DEFAULT_PREFERENCES, autoLockMinutes: 10 });
    expect((await loadPreferences()).autoLockMinutes).toBe(10);

    await savePreferences({ ...DEFAULT_PREFERENCES, autoLockMinutes: 2 });
    expect((await loadPreferences()).autoLockMinutes).toBe(2);

    await savePreferences({ ...DEFAULT_PREFERENCES, autoLockMinutes: 360 });
    expect((await loadPreferences()).autoLockMinutes).toBe(360);

    await savePreferences({ ...DEFAULT_PREFERENCES, autoLockMinutes: 1440 });
    expect((await loadPreferences()).autoLockMinutes).toBe(1440);

    expect(autoLockLabel(360)).toBe('6 h');
    expect(autoLockLabel(5)).toBe('5 min');
  });
});
