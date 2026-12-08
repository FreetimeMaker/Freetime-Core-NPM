import { compareReleaseVersions } from './notifications.js'

export class ElectronManifestReleaseSource {
    #base
    #fetch

    constructor(baseUrl, { fetch: fetchImpl = globalThis.fetch } = {}) {
        const url = new URL(baseUrl)
        if (
            url.protocol !== 'https:' ||
            url.username ||
            url.password ||
            url.search ||
            url.hash
        ) {
            throw new TypeError(
                'Expected an HTTPS feed base URL without credentials, query or fragment'
            )
        }
        url.pathname = url.pathname.replace(/\/*$/, '/')
        this.#base = url
        this.#fetch = fetchImpl
    }

    async latestRelease({ appId, platform, arch, channel }, { signal } = {}) {
        for (const segment of [platform, arch, channel]) {
            if (
                typeof segment !== 'string' ||
                !/^[a-z0-9][a-z0-9_-]*$/.test(segment)
            )
                throw new TypeError('Invalid feed target')
        }
        const endpoint = new URL(
            `${channel}/${platform}/${arch}.json`,
            this.#base
        )
        const timeout = AbortSignal.timeout(20_000)
        const fetch = this.#fetch
        const response = await fetch(endpoint.href, {
            headers: { Accept: 'application/json' },
            redirect: 'error',
            credentials: 'omit',
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
        if (!response.ok || !response.body) {
            await response.body?.cancel()
            throw new Error(
                `Electron manifest request failed (HTTP ${response.status})`
            )
        }
        const decoder = new TextDecoder()
        let size = 0
        let text = ''
        for await (const chunk of response.body) {
            size += chunk.byteLength
            if (size > 64 * 1024)
                throw new RangeError('Electron manifest exceeds 64 KiB')
            text += decoder.decode(chunk, { stream: true })
        }
        const manifest = JSON.parse(text + decoder.decode())
        if (
            manifest?.appId !== appId ||
            manifest.platform !== platform ||
            manifest.arch !== arch ||
            manifest.channel !== channel
        ) {
            throw new TypeError(
                'Electron manifest does not match the requested app and target'
            )
        }
        return { appId, platform, arch, channel, version: manifest.version }
    }
}

export class ElectronUpdater {
    #source

    constructor(source) {
        this.#source = source
    }

    async check({
        appId,
        installedVersion,
        platform = globalThis.process?.platform,
        arch = globalThis.process?.arch,
        channel = 'stable',
        signal,
    } = {}) {
        if (typeof appId !== 'string' || !appId.trim())
            throw new TypeError('An app ID is required')
        if (
            typeof installedVersion !== 'string' ||
            compareReleaseVersions(installedVersion, installedVersion) === null
        ) {
            throw new TypeError('Invalid installed Electron app version')
        }
        const target = { appId, platform, arch, channel }
        signal?.throwIfAborted()
        const release = await this.#source.latestRelease(target, { signal })
        signal?.throwIfAborted()
        if (Object.keys(target).some((key) => release?.[key] !== target[key]))
            return { type: 'targetMismatch' }
        const order =
            typeof release.version === 'string'
                ? compareReleaseVersions(release.version, installedVersion)
                : null
        if (order === null) return { type: 'missingVersion' }
        return order > 0
            ? { type: 'available', release }
            : { type: 'upToDate', latestVersion: release.version }
    }
}
