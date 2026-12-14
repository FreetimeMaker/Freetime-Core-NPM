import {
    fetchNotificationEntries,
    fetchDeveloperBlogMessage,
} from './notification-sources.js'

export const NotificationCategory = Object.freeze({
    UPDATES: 'UPDATES',
    CHANGELOGS: 'CHANGELOGS',
    DEVELOPER_MESSAGES: 'DEVELOPER_MESSAGES',
})
const { UPDATES, CHANGELOGS, DEVELOPER_MESSAGES } = NotificationCategory

export function compareReleaseVersions(candidate, installed) {
    const pattern = /^v?(\d+(?:\.\d+)*)(?:-([\da-z.-]+))?(?:\+[\da-z.-]+)?$/i
    const a = pattern.exec(candidate?.trim()),
        b = pattern.exec(installed?.trim())
    if (!a || !b) return null
    const compare = (left, right) => (left < right ? -1 : left > right ? 1 : 0)
    const x = a[1].split('.'),
        y = b[1].split('.')
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const order = compare(BigInt(x[i] ?? 0), BigInt(y[i] ?? 0))
        if (order) return order
    }
    if (!a[2] || !b[2]) return compare(!a[2], !b[2])
    const preA = a[2].split('.'),
        preB = b[2].split('.')
    for (let i = 0; i < Math.min(preA.length, preB.length); i++) {
        const left = preA[i],
            right = preB[i]
        const numericLeft = /^\d+$/.test(left),
            numericRight = /^\d+$/.test(right)
        const order =
            numericLeft && numericRight
                ? compare(BigInt(left), BigInt(right))
                : numericLeft !== numericRight
                  ? compare(numericRight, numericLeft)
                  : compare(left, right)
        if (order) return order
    }
    return compare(preA.length, preB.length)
}

export function notificationStorage(
    storage,
    prefix = 'freetime.notifications:'
) {
    return {
        get(key) {
            const value = storage.getItem(prefix + key)
            return value === null ? undefined : JSON.parse(value)
        },
        set: (key, ids) => storage.setItem(prefix + key, JSON.stringify(ids)),
    }
}

export function browserNotificationPoster({
    serviceWorkerRegistration,
    NotificationApi = globalThis.Notification,
} = {}) {
    return {
        hasPermission: () => NotificationApi?.permission === 'granted',
        requestPermission: () =>
            NotificationApi?.requestPermission() ?? Promise.resolve('denied'),
        async post({ key, entry }) {
            const options = {
                body: entry.body,
                tag: key,
                data: { url: entry.url },
            }
            if (serviceWorkerRegistration)
                await serviceWorkerRegistration.showNotification(
                    entry.title,
                    options
                )
            else new NotificationApi(entry.title, options)
            return true
        },
    }
}

function sourceId(source) {
    switch (source.type) {
        case 'github':
            return `github:${source.owner}/${source.repository}`
        case 'fdroid':
            return `fdroid:${source.apiUrl ?? ''}:${source.packageName}`
        case 'developerBlog':
            return `developer-blog:${source.apiUrl ?? ''}:${[...(source.categories ?? [])].sort().join(',')}`
        default:
            throw new TypeError('Unknown notification source type')
    }
}

export class FreetimeNotifications {
    #config
    #active
    #timer
    #polling

    constructor({
        sources = [],
        installedVersionName,
        installedVersionCode,
        store = new Map(),
        poster,
        fetchEntries = fetchNotificationEntries,
        fetchBlogMessage = fetchEntries === fetchNotificationEntries
            ? fetchDeveloperBlogMessage
            : undefined,
        intervalMs = 360 * 60_000,
        notifyOnFirstCheck = false,
        enabledCategories = Object.values(NotificationCategory),
        maxNotificationsPerCheck = 5,
    } = {}) {
        if (
            !Number.isSafeInteger(intervalMs) ||
            intervalMs < 15 * 60_000 ||
            intervalMs > 2_147_483_647
        )
            throw new RangeError(
                'Polling interval must be between 15 minutes and the timer limit'
            )
        if (
            !Number.isInteger(maxNotificationsPerCheck) ||
            maxNotificationsPerCheck < 1 ||
            maxNotificationsPerCheck > 50
        )
            throw new RangeError('Expected 1–50 notifications per check')
        const normalized = sources.map((source) => ({
            ...source,
            id: source.id ?? sourceId(source),
        }))
        const ids = normalized.map(({ id }) => id)
        if (
            ids.length > 50 ||
            new Set(ids).size !== ids.length ||
            ids.some(
                (id) => typeof id !== 'string' || !id.trim() || id.length > 1024
            )
        )
            throw new TypeError('Expected up to 50 unique source IDs')
        this.#config = {
            sources: normalized,
            installedVersionName,
            installedVersionCode,
            store,
            poster,
            fetchEntries,
            fetchBlogMessage,
            intervalMs,
            notifyOnFirstCheck,
            enabled: new Set(enabledCategories),
            maxNotificationsPerCheck,
        }
    }

    setCategoryEnabled(category, enabled) {
        if (!Object.values(NotificationCategory).includes(category))
            throw new TypeError('Unknown notification category')
        if (enabled) this.#config.enabled.add(category)
        else this.#config.enabled.delete(category)
    }

    checkNow() {
        if (!this.#active)
            this.#active = this.#check().finally(() => {
                this.#active = undefined
            })
        return this.#active
    }

    start({ onError = console.error } = {}) {
        if (this.#polling) return
        const token = {}
        this.#polling = token
        const tick = async () => {
            try {
                await this.checkNow()
            } catch (error) {
                onError(error)
            } finally {
                if (this.#polling === token)
                    this.#timer = setTimeout(tick, this.#config.intervalMs)
            }
        }
        void tick()
    }

    stop() {
        this.#polling = undefined
        clearTimeout(this.#timer)
    }

    async #check() {
        const {
            sources,
            store,
            poster,
            fetchEntries,
            fetchBlogMessage,
            enabled,
            notifyOnFirstCheck,
            installedVersionName,
            installedVersionCode,
            maxNotificationsPerCheck,
        } = this.#config
        const permissionGranted = Boolean(await poster?.hasPermission?.())
        const result = {
            checkedSources: 0,
            postedNotifications: 0,
            failures: Object.create(null),
            permissionGranted,
        }
        for (const source of sources) {
            const categories =
                source.type === 'github'
                    ? [UPDATES, CHANGELOGS]
                    : [source.type === 'fdroid' ? UPDATES : DEVELOPER_MESSAGES]
            if (!categories.some((category) => enabled.has(category))) continue
            try {
                const ids = new Set()
                const entries = (await fetchEntries(source)).filter(
                    ({ id }) => {
                        if (ids.has(id)) return false
                        ids.add(id)
                        return true
                    }
                )
                result.checkedSources++
                for (const category of categories) {
                    if (!enabled.has(category)) continue
                    const key = JSON.stringify([source.id, category])
                    const previous = await store.get(key)
                    const seen = new Set(previous)
                    const save = () => store.set(key, [...seen].slice(-500))
                    if (previous === undefined && !notifyOnFirstCheck) {
                        for (const entry of entries) seen.add(entry.id)
                        await save()
                        continue
                    }
                    for (const entry of entries) {
                        if (seen.has(entry.id)) continue
                        if (
                            ((category === UPDATES ||
                                category === CHANGELOGS) &&
                                !(entry.versionCode != null
                                    ? Number.isSafeInteger(
                                          installedVersionCode
                                      ) &&
                                      entry.versionCode > installedVersionCode
                                    : compareReleaseVersions(
                                          entry.versionName,
                                          installedVersionName
                                      ) > 0)) ||
                            (category === CHANGELOGS && !entry.body?.trim())
                        ) {
                            seen.add(entry.id)
                            continue
                        }
                        if (
                            !enabled.has(category) ||
                            !permissionGranted ||
                            result.postedNotifications >=
                                maxNotificationsPerCheck
                        )
                            break
                        let message = entry
                        if (
                            category === DEVELOPER_MESSAGES &&
                            fetchBlogMessage
                        ) {
                            try {
                                message = await fetchBlogMessage(source, entry)
                            } catch {
                                result.failures[source.id] =
                                    'Full blog text unavailable; delivered the post headline instead'
                                message = {
                                    ...entry,
                                    body: "Open the post to read the developer's message.",
                                }
                            }
                        }
                        if (!enabled.has(category)) break
                        if (
                            await poster.post({
                                key: JSON.stringify([
                                    source.id,
                                    category,
                                    entry.id,
                                ]),
                                category,
                                sourceId: source.id,
                                entry: message,
                            })
                        ) {
                            seen.add(entry.id)
                            result.postedNotifications++
                            await save()
                        }
                    }
                    await save()
                }
            } catch (error) {
                result.failures[source.id] =
                    error instanceof Error ? error.message : String(error)
            }
        }
        return result
    }
}
