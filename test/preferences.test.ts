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

  it('usa español por defecto y persiste el idioma elegido', async () => {
    expect(DEFAULT_PREFERENCES.language).toBe('es');
    expect((await loadPreferences()).language).toBe('es');

    await savePreferences({ ...DEFAULT_PREFERENCES, language: 'en' });
    expect((await loadPreferences()).language).toBe('en');

    await savePreferences({ ...DEFAULT_PREFERENCES, language: 'pt' });
    expect((await loadPreferences()).language).toBe('pt');

    await savePreferences({ ...DEFAULT_PREFERENCES, language: 'es' });
    expect((await loadPreferences()).language).toBe('es');
  });

  it('usa el tema oscuro por defecto y persiste el tema claro', async () => {
    expect(DEFAULT_PREFERENCES.theme).toBe('dark');
    const initial = await loadPreferences();
    expect(initial.theme).toBe('dark');

    await savePreferences({ ...DEFAULT_PREFERENCES, theme: 'light' });
    expect((await loadPreferences()).theme).toBe('light');

    await savePreferences({ ...DEFAULT_PREFERENCES, theme: 'dark' });
    expect((await loadPreferences()).theme).toBe('dark');
  });
});
