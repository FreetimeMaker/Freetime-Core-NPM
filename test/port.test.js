import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
    AppUpdater,
    BrowserMode,
    DonationTarget,
    FreetimeBrowser,
    FreetimePreferences,
    FreetimeWarnState,
    LumaGames,
    LumaStoreClient,
    LumaStoreHttpException,
    LumaUpdater,
    walletUriString,
} from 'freetime-core'

const app = {
    id: 'foo/bar',
    name: 'Example',
    package_name: 'org.example',
    version_code: '12',
    version: '1.2',
    summary: 'Example app',
}

test('store normalizes public wire fields and encodes paths and query values', async () => {
    const requests = []
    const store = new LumaStoreClient({
        fetch: async (url, options) => {
            requests.push([url, options.redirect])
            if (url.includes('/ratings'))
                return Response.json({ average: 4.2, count: 5 })
            return Response.json(url.includes('/apps?') ? [app] : app)
        },
    })
    const [listed] = await store.listApps('a & b', '', 'android')
    assert.equal(listed.summary, 'Example app')
    assert.equal(listed.versionCode, 12)
    assert.equal(listed.downloadCount, null)
    assert.deepEqual(await store.getApp('foo/bar'), listed)
    assert.deepEqual(await store.getRating('foo/bar'), {
        average: 4.2,
        count: 5,
    })
    await assert.rejects(store.getApp('..'), TypeError)
    assert.deepEqual(requests, [
        [
            'https://api.free-time.me/v2/lumastore/apps?search=a%20%26%20b&platform=android',
            'manual',
        ],
        ['https://api.free-time.me/v2/lumastore/apps/foo%2Fbar', 'manual'],
        [
            'https://api.free-time.me/v2/lumastore/apps/foo%2Fbar/ratings',
            'manual',
        ],
    ])
})

test('updater distinguishes update, package mismatch, missing versions and API errors', async () => {
    const updater = new LumaUpdater({
        getApp: (id, platform) => {
            assert.equal(id, 'foo/bar')
            assert.equal(platform, 'android')
            return { packageName: 'org.example', versionCode: 12 }
        },
    })
    assert.deepEqual(await updater.check('foo/bar', 'org.example', 11), {
        type: 'available',
        versionCode: 12,
        versionName: null,
        downloadUrl: null,
    })
    assert.deepEqual(await updater.check('foo/bar', 'org.example', 12), {
        type: 'upToDate',
        latestVersionCode: 12,
    })
    assert.deepEqual(await updater.check('foo/bar', 'org.other', 11), {
        type: 'packageMismatch',
    })
    const missing = new AppUpdater({
        latestRelease: () => ({ packageName: 'org.example', versionCode: 0 }),
    })
    assert.deepEqual(await missing.check('foo/bar', 'org.example', 11), {
        type: 'missingVersionCode',
    })
    const failing = new LumaUpdater(
        new LumaStoreClient({ fetch: () => new Response('', { status: 503 }) })
    )
    await assert.rejects(failing.check('foo/bar', 'org.example', 11), {
        name: LumaStoreHttpException.name,
        statusCode: 503,
    })
})

test('preferences persist, clamp hours and reset', (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'freetime-'))
    t.after(() => rmSync(directory, { recursive: true, force: true }))
    const file = join(directory, 'preferences.json')
    const preferences = new FreetimePreferences({ file })
    const initial = preferences.read()
    assert.equal(initial.darkHour, 19)
    preferences.update((state) => ({
        ...state,
        darkHour: 30,
        reduceMotion: true,
    }))
    const reloaded = new FreetimePreferences({ file })
    assert.deepEqual(reloaded.read(), {
        ...initial,
        darkHour: 23,
        reduceMotion: true,
    })
    reloaded.reset()
    assert.deepEqual(preferences.read(), initial)
})

test('browser enforces policy before invoking host adapters', async () => {
    const options = {
        mode: BrowserMode.IN_APP,
        allowedHosts: new Set(['EXAMPLE.org']),
        allowExternalFallback: false,
    }
    const url = 'https://example.org/page'
    assert.equal(
        (await FreetimeBrowser.open(url, options, () => true)).type,
        'success'
    )
    assert.equal(
        (await FreetimeBrowser.open(url, options, () => false)).type,
        'error'
    )
    for (const bad of [
        'http://example.org',
        'https://example.org.evil.test',
        'https://example.org@evil.test',
        'file:///tmp/test',
    ]) {
        assert.equal(
            (
                await FreetimeBrowser.open(bad, options, () =>
                    assert.fail('adapter called')
                )
            ).type,
            'error'
        )
    }
})

test('warning acknowledgement is version-scoped and wallet payloads default to addresses', () => {
    const options = { appName: 'Example', versionCode: 1, store: new Map() }
    const warning = new FreetimeWarnState(options)
    assert.equal(warning.visible, true)
    warning.acknowledge()
    assert.equal(new FreetimeWarnState(options).visible, false)
    assert.equal(
        new FreetimeWarnState({ ...options, versionCode: 2 }).visible,
        true
    )
    warning.reset()
    assert.equal(new FreetimeWarnState(options).visible, true)
    const wallet = DonationTarget.wallet('Bitcoin', ' BTC ', 'example')
    assert.equal(wallet.qrPayload, 'example')
    assert.equal(walletUriString(wallet), 'bitcoin:example')
})

test('games delegates game scoping to the host backend', () => {
    const games = new LumaGames({ forGame: (id) => ({ id }) })
    assert.deepEqual(games.forGame('game-1'), { id: 'game-1' })
    assert.throws(() => games.forGame(' '), TypeError)
})
