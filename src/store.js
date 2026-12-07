const baseUrl = 'https://api.free-time.me/v2/lumastore'
const maxResponseBytes = 16 * 1024 * 1024

export class LumaStoreHttpException extends Error {
    constructor(statusCode) {
        super(`Luma Store API returned HTTP ${statusCode}`)
        this.name = 'LumaStoreHttpException'
        this.statusCode = statusCode
    }
}

function query(params) {
    const pairs = Object.entries(params).filter(([, value]) => value?.trim())
    return pairs.length
        ? '?' +
              pairs
                  .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
                  .join('&')
        : ''
}

function appPath(id) {
    if (!id?.trim() || id === '.' || id === '..')
        throw new TypeError('A Luma Store app ID is required')
    return `/apps/${encodeURIComponent(id)}`
}

const text = (value) =>
    typeof value === 'string' && value.trim() ? value : null
function integer(value) {
    if (typeof value === 'string' && /^[+-]?\d+$/.test(value))
        value = Number(value)
    return Number.isSafeInteger(value) ? value : null
}

function toApp(row) {
    if (typeof row?.id !== 'string' || typeof row.name !== 'string')
        throw new TypeError('Invalid Luma Store app')
    return {
        id: row.id,
        name: row.name,
        packageName: text(row.package_name),
        summary: text(row.short_description) ?? text(row.summary),
        description: text(row.description),
        category: text(row.category),
        iconUrl: text(row.icon_url),
        versionName: text(row.version_name) ?? text(row.version),
        versionCode: integer(row.version_code),
        downloadUrl: text(row.download_url),
        downloadCount: integer(row.download_count),
    }
}

export class LumaStoreClient {
    #fetch
    constructor({ fetch: fetchImpl = globalThis.fetch } = {}) {
        this.#fetch = fetchImpl
    }

    async #get(path) {
        const fetch = this.#fetch
        const response = await fetch(baseUrl + path, {
            headers: { Accept: 'application/json' },
            redirect: 'manual',
            signal: AbortSignal.timeout(35_000),
        })
        if (!response.ok) {
            await response.body?.cancel()
            throw new LumaStoreHttpException(response.status)
        }
        if (!response.body)
            throw new TypeError('Missing Luma Store response body')
        const decoder = new TextDecoder()
        const chunks = []
        let size = 0
        for await (const chunk of response.body) {
            size += chunk.byteLength
            if (size > maxResponseBytes)
                throw new Error('Luma Store response is too large')
            chunks.push(decoder.decode(chunk, { stream: true }))
        }
        chunks.push(decoder.decode())
        return JSON.parse(chunks.join(''))
    }

    async listApps(search, categoryId, platform) {
        const rows = await this.#get(
            '/apps' + query({ search, category: categoryId, platform })
        )
        if (!Array.isArray(rows))
            throw new TypeError('Invalid Luma Store catalog')
        return rows.map(toApp)
    }

    async getApp(id, platform) {
        return toApp(await this.#get(appPath(id) + query({ platform })))
    }

    async getRating(id) {
        const rating = await this.#get(appPath(id) + '/ratings')
        const average =
            typeof rating?.average === 'number'
                ? rating.average
                : Number(text(rating?.average) ?? NaN)
        const count = integer(rating?.count)
        if (!Number.isFinite(average) || count === null)
            throw new TypeError('Invalid Luma Store rating')
        return { average, count }
    }
}

export class AppUpdater {
    #source
    constructor(source) {
        this.#source = source
    }

    async check(appId, packageName, installedVersionCode) {
        if (!appId?.trim()) throw new TypeError('An app ID is required')
        if (!packageName?.trim())
            throw new TypeError('A package name is required')
        if (
            !Number.isSafeInteger(installedVersionCode) ||
            installedVersionCode <= 0
        ) {
            throw new TypeError(
                'The installed version code must be a positive safe integer'
            )
        }
        const release = await this.#source.latestRelease(appId)
        if (release.packageName !== packageName)
            return { type: 'packageMismatch' }
        const latest = release.versionCode
        if (!Number.isSafeInteger(latest) || latest <= 0)
            return { type: 'missingVersionCode' }
        if (latest <= installedVersionCode)
            return { type: 'upToDate', latestVersionCode: latest }
        return {
            type: 'available',
            versionCode: latest,
            versionName: release.versionName ?? null,
            downloadUrl: release.downloadUrl ?? null,
        }
    }
}

export class LumaUpdater extends AppUpdater {
    constructor(store = new LumaStoreClient()) {
        super({ latestRelease: (id) => store.getApp(id, 'android') })
    }
}
