import test from 'node:test'
import assert from 'node:assert/strict'
import { ElectronUpdater, ElectronManifestReleaseSource } from 'freetime-core'

for (const [platform, arch] of [
    ['win32', 'x64'],
    ['darwin', 'arm64'],
    ['linux', 'x64'],
]) {
    test(`selects Electron feed for ${platform}/${arch}`, async () => {
        const target = { appId: 'example', platform, arch, channel: 'beta' }
        const source = new ElectronManifestReleaseSource(
            'https://example.org/releases',
            {
                fetch(url) {
                    assert.equal(
                        url,
                        `https://example.org/releases/beta/${platform}/${arch}.json`
                    )
                    return Response.json({
                        ...target,
                        version: '2.10.0-beta.2',
                    })
                },
            }
        )
        const updater = new ElectronUpdater(source)
        assert.equal(
            (
                await updater.check({
                    ...target,
                    installedVersion: '2.10.0-beta.1',
                })
            ).type,
            'available'
        )
        assert.equal(
            (await updater.check({ ...target, installedVersion: '2.10.0' }))
                .type,
            'upToDate'
        )
        await assert.rejects(
            updater.check({
                ...target,
                appId: 'other',
                installedVersion: '2.0.0',
            }),
            /does not match/
        )
    })
}
