import test from 'node:test'
import assert from 'node:assert/strict'
import { createBrowserView, createEmbeddedPanel } from 'freetime-core'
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

test('browser view retries and ignores stale navigation callbacks', () => {
    const document = {
        createElement() {
            return {
                append(...children) {
                    this.children = children
                },
                setAttribute() {},
                removeAttribute() {},
                replaceChildren() {},
                addEventListener() {},
                removeEventListener() {},
            }
        },
    }
    const attempts = []
    let cleaned = 0
    const browser = createBrowserView('https://example.org/', {
        document,
        mount(_container, _url, events) {
            attempts.push(events)
            return () => cleaned++
        },
    })
    try {
        const [status, progress, retry, external] = browser.element.children
        assert.equal(external.rel, 'noopener noreferrer')
        attempts[0].progress(0.5)
        assert.equal(progress.value, 0.5)
        attempts[0].failed()
        assert.equal(retry.hidden, false)
        browser.retry()
        assert.equal(cleaned, 1)
        attempts[0].failed()
        assert.equal(status.textContent, 'Loading…')
        attempts[1].loaded()
        assert.equal(progress.hidden, true)
        assert.equal(retry.hidden, true)
    } finally {
        browser.dispose()
    }
    assert.equal(cleaned, 2)
})
