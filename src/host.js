import { FreetimeResult, FreetimeStoredBrowserMode } from './core.js'

export const BrowserMode = FreetimeStoredBrowserMode

function isAllowed(url, { allowHttp = false, allowedHosts = [] } = {}) {
    if (
        typeof url !== 'string' ||
        /[\s\u0000-\u001f\u007f]/u.test(url) ||
        url.includes('\\') ||
        !/^https?:\/\/[^/]/i.test(url)
    )
        return false
    let parsed
    try {
        parsed = new URL(url)
    } catch {
        return false
    }
    const hosts = [...allowedHosts]
    return (
        !!parsed?.hostname &&
        !parsed.username &&
        !parsed.password &&
        (parsed.protocol === 'https:' ||
            (allowHttp && parsed.protocol === 'http:')) &&
        (hosts.length === 0 ||
            hosts.some((host) => host.toLowerCase() === parsed.hostname))
    )
}

async function open(url, options = {}, openInApp) {
    try {
        if (!isAllowed(url, options))
            throw new Error('URL is not allowed by BrowserOptions')
        const {
            mode = BrowserMode.EXTERNAL,
            allowExternalFallback = true,
            openExternal,
        } = options
        if (mode === BrowserMode.IN_APP) {
            if ((await openInApp?.(url)) === true)
                return FreetimeResult.success()
            if (!allowExternalFallback)
                throw new Error('No in-app browser handled the URL')
        } else if (mode !== BrowserMode.EXTERNAL) {
            throw new TypeError('Invalid browser mode')
        }
        if (typeof openExternal !== 'function')
            throw new Error('No external browser adapter configured')
        await openExternal(url)
        return FreetimeResult.success()
    } catch (error) {
        return FreetimeResult.error(error)
    }
}

export const FreetimeBrowser = Object.freeze({
    isAllowed,
    open,
    openExternal: (url, openExternal) => open(url, { openExternal }),
})

export const DonationTarget = Object.freeze({
    link: (label, url) => ({ type: 'link', label, url }),
    wallet: (label, currency, address, qrPayload = address) => ({
        type: 'wallet',
        label,
        currency,
        address,
        qrPayload,
    }),
})

export function walletUriString({ currency, address }) {
    const normalized = currency.trim().toLowerCase()
    const scheme =
        new Map([
            ['btc', 'bitcoin'],
            ['ltc', 'litecoin'],
            ['eth', 'ethereum'],
        ]).get(normalized) ?? normalized
    if (!/^[a-z][a-z0-9+.-]*$/.test(scheme))
        throw new TypeError('Invalid wallet URI scheme')
    return `${scheme}:${address}`
}

export const FreetimeWarnFrequency = Object.freeze({
    ONCE: 'ONCE',
    ONCE_PER_VERSION: 'ONCE_PER_VERSION',
    ALWAYS: 'ALWAYS',
})

export class FreetimeWarnState {
    #store
    #key
    #frequency
    #versionCode
    #visible

    constructor({
        appName,
        versionCode,
        warningId = 'android-distribution-notice',
        frequency = 'ONCE_PER_VERSION',
        store = new Map(),
    }) {
        if (!appName?.trim())
            throw new TypeError('FreetimeWarn requires a non-blank appName')
        if (!Object.values(FreetimeWarnFrequency).includes(frequency))
            throw new TypeError('Invalid warning frequency')
        if (!Number.isSafeInteger(versionCode))
            throw new TypeError('A safe integer version code is required')
        this.appName = appName.trim()
        this.#key = JSON.stringify([warningId, this.appName])
        this.#store = store
        this.#frequency = frequency
        this.#versionCode = versionCode
        this.#visible =
            frequency === 'ALWAYS' ||
            store.get(this.#key) !== (frequency === 'ONCE' ? true : versionCode)
    }

    get visible() {
        return this.#visible
    }
    show() {
        this.#visible = true
    }
    dismiss() {
        this.#visible = false
    }
    acknowledge() {
        if (this.#frequency !== 'ALWAYS')
            this.#store.set(
                this.#key,
                this.#frequency === 'ONCE' ? true : this.#versionCode
            )
        this.dismiss()
    }
    reset() {
        this.#store.delete(this.#key)
        this.show()
    }
}
