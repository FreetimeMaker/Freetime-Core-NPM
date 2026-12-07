export const FreetimeCore = Object.freeze({
    SDK_NAME: 'Freetime Core',
    SDK_VERSION: '4.1.0',
})
export const FreetimeResult = Object.freeze({
    success: (value) => ({ type: 'success', value }),
    error: (throwable) => ({ type: 'error', throwable }),
})

export const FreetimeStoredThemeMode = Object.freeze({
    SYSTEM: 'SYSTEM',
    LIGHT: 'LIGHT',
    DARK: 'DARK',
    OLED: 'OLED',
    AUTO_TIME: 'AUTO_TIME',
})
export const FreetimeStoredBrowserMode = Object.freeze({
    EXTERNAL: 'EXTERNAL',
    IN_APP: 'IN_APP',
})
const defaults = {
    themeMode: 'AUTO_TIME',
    browserMode: 'EXTERNAL',
    darkHour: 19,
    lightHour: 7,
    reduceMotion: false,
    reduceTransparency: false,
    highContrast: false,
    floatingBottomNavigationGlassEnabled: true,
}

function preferencesState(input) {
    const state = { ...defaults }
    for (const [key, fallback] of Object.entries(defaults)) {
        const value = input[key]
        if (typeof fallback === 'boolean' && typeof value === 'boolean')
            state[key] = value
        if (typeof fallback === 'number' && Number.isInteger(value))
            state[key] = Math.max(0, Math.min(23, value))
    }
    if (Object.values(FreetimeStoredThemeMode).includes(input.themeMode))
        state.themeMode = input.themeMode
    if (Object.values(FreetimeStoredBrowserMode).includes(input.browserMode))
        state.browserMode = input.browserMode
    return state
}

export class FreetimePreferences {
    #storage
    #state = { ...defaults }

    constructor({ storage, file } = {}) {
        if (file !== undefined)
            throw new TypeError(
                'File preferences require the Node.js entry point'
            )
        this.#storage = storage
    }

    read() {
        if (!this.#storage) return { ...this.#state }
        const input = this.#storage.read()
        if (input === undefined) return { ...defaults }
        if (!input || typeof input !== 'object' || Array.isArray(input))
            throw new TypeError('Invalid stored preferences')
        return preferencesState(input)
    }

    update(transform) {
        const input = transform(this.read())
        if (
            !input ||
            typeof input !== 'object' ||
            Array.isArray(input) ||
            typeof input.then === 'function'
        ) {
            throw new TypeError('Expected a synchronous preferences transform')
        }
        const state = preferencesState(input)
        if (this.#storage) this.#storage.write({ ...state })
        else this.#state = state
        return { ...state }
    }

    reset() {
        this.#storage?.reset()
        this.#state = { ...defaults }
    }
}

export function webPreferencesStorage(storage, key = 'freetime.preferences') {
    return {
        read() {
            const value = storage.getItem(key)
            return value === null ? undefined : JSON.parse(value)
        },
        write: (state) => storage.setItem(key, JSON.stringify(state)),
        reset: () => storage.removeItem(key),
    }
}
