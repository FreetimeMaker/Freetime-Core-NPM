import test from 'node:test'
import assert from 'node:assert/strict'
import {
    FreetimeDiagnostics,
    FreetimeNotifications,
    fetchDeveloperBlogMessage,
    designNavigationType,
    designNavigationSelectedIndex,
} from 'freetime-core'

test('diagnostics export only fixed metadata and explicit module statuses', () => {
    const report = FreetimeDiagnostics.createReport(
        new Map([['store', 'Available']])
    )
    assert.match(report, /sdk-version: 4\.2\.0/)
    assert.match(report, /module\.store: Available/)
    assert.match(report, /module\.core: Unknown/)
    assert.throws(
        () =>
            FreetimeDiagnostics.createReport(
                new Map([['private', 'Available']])
            ),
        { message: 'Unsupported Freetime module ID' }
    )
    assert.throws(
        () => FreetimeDiagnostics.createReport(new Map([['store', 'private']])),
        { message: 'Unsupported Freetime module status' }
    )
})

test('adaptive navigation uses upstream breakpoints and never selects a fallback ID', () => {
    assert.deepEqual([599, 600, 839, 840].map(designNavigationType), [
        'BottomBar',
        'Rail',
        'Rail',
        'Drawer',
    ])
    assert.equal(
        designNavigationSelectedIndex(['home', 'settings'], 'settings'),
        1
    )
    assert.equal(designNavigationSelectedIndex(['home'], 'settings'), -1)
    assert.throws(
        () => designNavigationSelectedIndex(['home', 'home'], 'home'),
        TypeError
    )
})

test('changelogs require both a newer release and non-blank notes', async () => {
    const delivered = []
    const engine = new FreetimeNotifications({
        sources: [{ type: 'github', owner: 'org', repository: 'app' }],
        installedVersionName: '2.0',
        notifyOnFirstCheck: true,
        fetchEntries: () => [
            { id: 'old', versionName: '1.0', body: 'Notes' },
            { id: 'blank', versionName: '3.0', body: '  ' },
            { id: 'new', versionName: '4.0', body: 'Notes' },
        ],
        poster: {
            hasPermission: () => true,
            post: (item) => delivered.push([item.category, item.entry.id]),
        },
    })
    await engine.checkNow()
    assert.deepEqual(delivered, [
        ['UPDATES', 'blank'],
        ['UPDATES', 'new'],
        ['CHANGELOGS', 'new'],
    ])
})

test('blog details use the encoded slug and cap markdown length', async () => {
    const entry = await fetchDeveloperBlogMessage(
        { type: 'developerBlog' },
        { id: 'news/item', title: 'Headline' },
        {
            fetch(url) {
                assert.equal(
                    url,
                    'https://api.free-time.me/v2/blog/posts/news%2Fitem'
                )
                return Response.json({ markdown: 'A'.repeat(9000) })
            },
        }
    )
    assert.equal(entry.title, 'Headline')
    assert.equal(entry.body.length, 8000)
})
