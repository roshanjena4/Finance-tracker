import {
  initialPreferencesState,
  isThemeMode,
  preferencesReducer,
  themeModeChanged,
} from './preferences-slice';

describe('preferences slice', () => {
  it('starts by following the system', () => {
    expect(initialPreferencesState.themeMode).toBe('system');
  });
  it('changes the theme mode', () => {
    expect(preferencesReducer(initialPreferencesState, themeModeChanged('dark')).themeMode).toBe('dark');
  });
  it('recognises only known modes', () => {
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('sepia')).toBe(false);
    expect(isThemeMode(null)).toBe(false);
  });
});
