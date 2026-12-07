import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolveTheme, ThemeMode } from 'freetime-core'

test('browser condition selects the same portable API without Node file storage', () => {
    execFileSync(process.execPath, [
        '--conditions=browser',
        '--input-type=module',
        '-e',
        `
        import assert from 'node:assert/strict'
        import { FreetimePreferences, webPreferencesStorage } from 'freetime-core'
        const values = new Map()
        const storage = webPreferencesStorage({
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
            removeItem: (key) => values.delete(key),
        })
        const preferences = new FreetimePreferences({ storage })
        preferences.update((state) => ({ ...state, highContrast: true }))
        assert.equal(new FreetimePreferences({ storage }).read().highContrast, true)
        preferences.reset()
        assert.equal(preferences.read().highContrast, false)
        assert.throws(() => new FreetimePreferences({ file: './unavailable.json' }), /Node.js entry point/)
    `,
    ])
})

test('theme resolution follows the upstream schedule and OLED behavior', () => {
    for (const [currentHour, isDark] of [
        [6, true],
        [7, false],
        [18, false],
        [19, true],
    ]) {
        assert.equal(resolveTheme({ currentHour }).isDark, isDark)
    }
    assert.equal(
        resolveTheme({ lightHour: 19, darkHour: 7, currentHour: 12 }).isDark,
        true
    )
    assert.equal(
        resolveTheme({
            lightHour: 9,
            darkHour: 9,
            currentHour: 12,
            systemDark: true,
        }).isDark,
        true
    )
    assert.deepEqual(
        resolveTheme({
            themeMode: ThemeMode.OLED,
            floatingBottomNavigationGlassEnabled: false,
        }),
        {
            isDark: true,
            oled: true,
            floatingBottomNavigationGlassEnabled: false,
        }
    )
})
