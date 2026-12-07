import { FreetimeStoredThemeMode } from './core.js'

export const ThemeMode = FreetimeStoredThemeMode

export function resolveTheme({
    themeMode = ThemeMode.AUTO_TIME,
    lightHour = 7,
    darkHour = 19,
    currentHour = new Date().getHours(),
    systemDark = false,
    floatingBottomNavigationGlassEnabled = true,
} = {}) {
    if (
        ![lightHour, darkHour, currentHour].every(Number.isInteger) ||
        currentHour < 0 ||
        currentHour > 23
    ) {
        throw new TypeError(
            'Expected integer hours and a current hour between 0 and 23'
        )
    }
    const light = Math.min(23, Math.max(0, lightHour))
    const dark = Math.min(23, Math.max(0, darkHour))
    let isDark
    switch (themeMode) {
        case ThemeMode.SYSTEM:
            isDark = systemDark
            break
        case ThemeMode.LIGHT:
            isDark = false
            break
        case ThemeMode.DARK:
        case ThemeMode.OLED:
            isDark = true
            break
        case ThemeMode.AUTO_TIME:
            isDark =
                light === dark
                    ? systemDark
                    : dark > light
                      ? currentHour >= dark || currentHour < light
                      : currentHour >= dark && currentHour < light
            break
        default:
            throw new TypeError('Invalid theme mode')
    }
    return {
        isDark,
        oled: themeMode === ThemeMode.OLED,
        floatingBottomNavigationGlassEnabled,
    }
}
