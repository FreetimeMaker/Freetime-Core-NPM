import test from 'node:test'
import assert from 'node:assert/strict'
import { createEmbeddedPanel } from 'freetime-core'
test('embedded browser validates the initial URL and defaults to full sandbox', () => {
    const attributes = new Map()
    const document = {
        createElement(tag) {
            assert.equal(tag, 'iframe')
            return {
                setAttribute: (name, value) => attributes.set(name, value),
            }
        },
    }
    assert.throws(
        () =>
            createEmbeddedPanel('https://other.example/', {
                document,
                allowedHosts: ['example.org'],
            }),
        /not allowed/
    )
    const frame = createEmbeddedPanel('https://example.org/', { document })
    assert.equal(frame.src, 'https://example.org/')
    assert.equal(frame.referrerPolicy, 'no-referrer')
    assert.equal(attributes.get('sandbox'), '')
    createEmbeddedPanel('https://example.org/', {
        document,
        allowJavaScript: true,
    })
    assert.equal(attributes.get('sandbox'), 'allow-scripts')
})
