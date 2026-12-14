import test from 'node:test'
import assert from 'node:assert/strict'
import {
    fetchNotificationEntries,
    FreetimeNotifications,
    parseFDroidVersions,
    parseDeveloperBlog,
} from 'freetime-core'

test('GitHub excludes drafts and prereleases and sorts dated releases', async () => {
    const release = (id, extra = {}) => ({
        id,
        tag_name: `v${id}`,
        html_url: `https://github.com/example/app/releases/tag/v${id}`,
        published_at: `2026-01-0${id}T00:00:00Z`,
        ...extra,
    })
    const entries = await fetchNotificationEntries(
        { type: 'github', owner: 'example', repository: 'app' },
        {
            fetch: (url) => {
                assert.equal(
                    url,
                    'https://api.github.com/repos/example/app/releases?per_page=100'
                )
                return Response.json([
                    release(1),
                    release(2),
                    release(3, { draft: true }),
                    release(4, { prerelease: true }),
                ])
            },
        }
    )
    assert.deepEqual(
        entries.map(({ versionName }) => versionName),
        ['v2', 'v1']
    )
})

test('F-Droid respects the suggested version and checks the package', () => {
    const source = { packageName: 'org.example' }
    const rows = [
        { versionCode: 1, versionName: '1' },
        { versionCode: 2, versionName: '2' },
    ]
    assert.equal(
        parseFDroidVersions(
            { packages: { 'org.example': rows }, suggestedVersionCode: '1' },
            source
        )[0].versionCode,
        1
    )
    assert.throws(
        () =>
            parseFDroidVersions(
                { packageName: 'org.other', packages: rows },
                source
            ),
        /does not match/
    )
})

test('blog requires all categories, matches case-insensitively and encodes slugs', () => {
    const entries = parseDeveloperBlog(
        {
            posts: [
                {
                    slug: 'news & updates',
                    title: 'Updates',
                    categories: ['News', 'Updates'],
                    releaseTimestamp: 1,
                },
                {
                    slug: 'news',
                    title: 'News',
                    categories: ['News'],
                    releaseTimestamp: 2,
                },
            ],
        },
        { categories: ['NEWS', 'updates'] }
    )
    assert.deepEqual(
        entries.map(({ url }) => url),
        ['https://blog.free-time.me/blog/?post=news+%26+updates']
    )
})

test('polling baselines silently, coalesces checks and remembers delivered IDs across instances', async () => {
    const store = new Map()
    const delivered = []
    let fetches = 0
    let version = 1
    const config = {
        sources: [{ type: 'github', owner: 'example', repository: 'app' }],
        installedVersionName: '1.0',
        store,
        poster: {
            hasPermission: () => true,
            post: (message) => {
                delivered.push(message)
                return true
            },
        },
        fetchEntries: () => {
            fetches++
            return [
                {
                    id: String(version),
                    versionName: `v${version}.0`,
                    body: 'Release notes',
                },
            ]
        },
    }
    const notifications = new FreetimeNotifications(config)
    assert.equal(notifications.checkNow(), notifications.checkNow())
    assert.equal((await notifications.checkNow()).postedNotifications, 0)
    assert.equal(fetches, 1)
    version = 2
    assert.equal((await notifications.checkNow()).postedNotifications, 2)
    assert.equal(
        (await new FreetimeNotifications(config).checkNow())
            .postedNotifications,
        0
    )
    assert.deepEqual(
        delivered.map(({ category }) => category),
        ['UPDATES', 'CHANGELOGS']
    )
    assert.notEqual(delivered[0].key, delivered[1].key)
})

test('a denied or failed delivery is retried, and start checks immediately', async () => {
    let permission = false
    let deliver = false
    let calls = 0
    const notifications = new FreetimeNotifications({
        sources: [{ type: 'developerBlog' }],
        notifyOnFirstCheck: true,
        fetchEntries: () => [{ id: 'post', title: 'Post' }],
        poster: {
            hasPermission: () => permission,
            post: () => {
                calls++
                return deliver
            },
        },
    })
    notifications.start()
    try {
        assert.equal((await notifications.checkNow()).permissionGranted, false)
        assert.equal(calls, 0)
    } finally {
        notifications.stop()
    }
    permission = true
    assert.equal((await notifications.checkNow()).postedNotifications, 0)
    deliver = true
    assert.equal((await notifications.checkNow()).postedNotifications, 1)
    assert.equal((await notifications.checkNow()).postedNotifications, 0)
    assert.equal(calls, 2)
})
