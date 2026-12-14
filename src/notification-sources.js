const segment = (value) => {
    if (
        typeof value !== 'string' ||
        !/^[\w.-]+$/.test(value) ||
        value === '.' ||
        value === '..'
    )
        throw new TypeError('Invalid repository path segment')
    return value
}

function httpsUrl(value) {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password)
        throw new TypeError('Expected HTTPS without credentials')
    return url
}

function requiredText(value) {
    if (typeof value !== 'string' || !value.trim())
        throw new TypeError('Expected non-empty text')
    return value
}

function integer(value) {
    const number =
        typeof value === 'string' && /^-?\d+$/.test(value)
            ? Number(value)
            : value
    if (!Number.isSafeInteger(number))
        throw new TypeError('Expected a safe integer')
    return number
}

export function parseGitHubReleases(rows, { includePrereleases = false } = {}) {
    const releases = rows.filter(
        (row) => !row.draft && (includePrereleases || !row.prerelease)
    )
    const dated = releases.map((row) => {
        const timestamp =
            row.published_at == null ? null : Date.parse(row.published_at)
        if (Number.isNaN(timestamp))
            throw new TypeError('Invalid release timestamp')
        return { row, timestamp }
    })
    if (dated.every(({ timestamp }) => timestamp !== null))
        dated.sort((a, b) => b.timestamp - a.timestamp)
    return dated.slice(0, 100).map(({ row }) => {
        const versionName = requiredText(row.tag_name)
        return {
            id: String(integer(row.id)),
            title: row.name?.trim() ? row.name : versionName,
            body: row.body ?? '',
            url: httpsUrl(row.html_url).href,
            versionName,
        }
    })
}

export function parseFDroidVersions(root, { packageName }) {
    if (
        typeof packageName !== 'string' ||
        !/^[\w]+(?:\.[\w]+)+$/.test(packageName)
    )
        throw new TypeError('Invalid package name')
    if (Object.hasOwn(root, 'packageName') && root.packageName !== packageName)
        throw new TypeError('Package does not match source')
    const rows = Array.isArray(root.packages)
        ? root.packages
        : root.packages?.[packageName]
    if (!Array.isArray(rows)) throw new TypeError('Package missing from index')
    const suggested =
        root.apps?.find((app) => app.packageName === packageName)
            ?.suggestedVersionCode ?? root.suggestedVersionCode
    const versions = rows.map((row) => {
        const code = integer(row.versionCode)
        if (code <= 0) throw new TypeError('Expected a positive version code')
        return { row, code }
    })
    const selected =
        suggested == null
            ? versions.reduce(
                  (best, entry) =>
                      !best || entry.code > best.code ? entry : best,
                  null
              )
            : versions.find(({ code }) => code === integer(suggested))
    if (!selected) {
        if (suggested != null)
            throw new TypeError('Suggested version missing from packages')
        return []
    }
    return [
        {
            id: `${packageName}:${selected.code}`,
            title: packageName,
            body: '',
            url: `https://f-droid.org/packages/${packageName}/`,
            versionCode: selected.code,
            versionName: requiredText(selected.row.versionName),
        },
    ]
}

export function parseDeveloperBlog(
    root,
    { categories = [], blogUrl = 'https://blog.free-time.me' } = {}
) {
    const requested = [...categories].map((category) => category.toLowerCase())
    const base = httpsUrl(blogUrl)
    base.pathname = `${base.pathname.replace(/\/+$/, '')}/blog/`
    base.search = ''
    base.hash = ''
    return root.posts
        .map((row) => ({
            row,
            timestamp: integer(row.releaseTimestamp),
            categories: row.categories.map((category) =>
                category.toLowerCase()
            ),
        }))
        .filter((post) =>
            requested.every((category) => post.categories.includes(category))
        )
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 100)
        .map(({ row }) => {
            const id = requiredText(row.slug)
            const url = new URL(base)
            url.searchParams.set('post', id)
            return {
                id,
                title: requiredText(row.title),
                body: row.categories.join(', '),
                url: url.href,
            }
        })
}

export async function fetchNotificationEntries(
    source,
    { fetch: fetchImpl = globalThis.fetch, signal } = {}
) {
    let url, parse
    switch (source.type) {
        case 'github':
            url = `https://api.github.com/repos/${segment(source.owner)}/${segment(source.repository)}/releases?per_page=100`
            parse = parseGitHubReleases
            break
        case 'fdroid':
            url =
                source.apiUrl ??
                `https://f-droid.org/api/v1/packages/${encodeURIComponent(requiredText(source.packageName))}`
            parse = parseFDroidVersions
            break
        case 'developerBlog':
            url = source.apiUrl ?? 'https://api.free-time.me/v2/blog/posts'
            parse = parseDeveloperBlog
            break
        default:
            throw new TypeError('Unknown notification source type')
    }
    return parse(await fetchSourceJson(url, { fetchImpl, signal }), source)
}

export async function fetchDeveloperBlogMessage(
    source,
    entry,
    { fetch: fetchImpl = globalThis.fetch, signal } = {}
) {
    const slug = requiredText(entry.id)
    if (slug === '.' || slug === '..')
        throw new TypeError('Invalid blog post slug')
    const url = httpsUrl(
        source.apiUrl ?? 'https://api.free-time.me/v2/blog/posts'
    )
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/${encodeURIComponent(slug)}`
    url.search = ''
    url.hash = ''
    const post = await fetchSourceJson(url, { fetchImpl, signal })
    if (typeof post?.markdown !== 'string')
        throw new TypeError('Missing blog message text')
    return {
        ...entry,
        title: post.title == null ? entry.title : requiredText(post.title),
        body: post.markdown.slice(0, 8000),
    }
}

async function fetchSourceJson(url, { fetchImpl, signal }) {
    const timeout = AbortSignal.timeout(20_000)
    const response = await fetchImpl(httpsUrl(url).href, {
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (!response.ok) {
        await response.body?.cancel()
        throw new Error(`Notification source returned HTTP ${response.status}`)
    }
    return response.json()
}
