import { FreetimeBrowser } from './host.js'

/** Browsers cannot enforce a host allowlist beyond host-initiated navigations. */
export function createEmbeddedPanel(
    url,
    {
        document = globalThis.document,
        title = 'Embedded browser',
        allowJavaScript = false,
        allowedHosts,
        allowHttp,
    } = {}
) {
    if (!FreetimeBrowser.isAllowed(url, { allowedHosts, allowHttp }))
        throw new TypeError('Embedded browser URL is not allowed')
    if (!document?.createElement)
        throw new TypeError('An embedded browser requires a DOM document')
    const frame = document.createElement('iframe')
    frame.title = title
    frame.setAttribute('sandbox', allowJavaScript ? 'allow-scripts' : '')
    frame.referrerPolicy = 'no-referrer'
    frame.src = url
    return frame
}

export function createBrowserView(
    url,
    {
        document = globalThis.document,
        mount,
        timeoutMs = 20_000,
        ...options
    } = {}
) {
    if (!FreetimeBrowser.isAllowed(url, options))
        throw new TypeError('Embedded browser URL is not allowed')
    if (!document?.createElement)
        throw new TypeError('A browser view requires a DOM document')
    if (
        !Number.isSafeInteger(timeoutMs) ||
        timeoutMs < 1 ||
        timeoutMs > 2_147_483_647
    )
        throw new RangeError('Invalid browser load timeout')
    const view = document.createElement('section')
    const indicator = document.createElement('progress')
    indicator.setAttribute('aria-label', 'Page loading progress')
    indicator.max = 1
    const status = document.createElement('p')
    status.setAttribute('role', 'status')
    const retryButton = document.createElement('button')
    retryButton.type = 'button'
    retryButton.textContent = 'Retry'
    const external = document.createElement('a')
    external.href = url
    external.target = '_blank'
    external.rel = 'noopener noreferrer'
    external.textContent = 'Open externally'
    const content = document.createElement('div')
    view.append(status, indicator, retryButton, external, content)
    let generation = 0
    let timer
    let cleanup
    let disposed = false

    function retry() {
        if (disposed) return
        const attempt = ++generation
        clearTimeout(timer)
        cleanup?.()
        cleanup = undefined
        content.replaceChildren()
        indicator.hidden = false
        indicator.removeAttribute('value')
        retryButton.hidden = true
        status.textContent = 'Loading…'
        let settled = false
        const finish = (message) => {
            if (generation !== attempt || settled) return
            settled = true
            clearTimeout(timer)
            indicator.hidden = true
            status.textContent = message
            retryButton.hidden = !message
        }
        const events = {
            loaded: () => finish(''),
            failed: () => finish('Could not load this page.'),
            progress(value) {
                if (
                    generation === attempt &&
                    !settled &&
                    Number.isFinite(value)
                )
                    indicator.value = Math.max(0, Math.min(1, value))
            },
        }
        timer = setTimeout(
            () => finish('The page did not load in time.'),
            timeoutMs
        )
        try {
            if (mount) cleanup = mount(content, url, events)
            else {
                const frame = createEmbeddedPanel(url, { ...options, document })
                frame.addEventListener('load', events.loaded)
                frame.addEventListener('error', events.failed)
                cleanup = () => {
                    frame.removeEventListener('load', events.loaded)
                    frame.removeEventListener('error', events.failed)
                    frame.remove()
                }
                content.append(frame)
            }
        } catch {
            events.failed()
        }
    }
    retryButton.addEventListener('click', retry)
    retry()
    return {
        element: view,
        retry,
        dispose() {
            if (disposed) return
            disposed = true
            generation++
            clearTimeout(timer)
            cleanup?.()
            retryButton.removeEventListener('click', retry)
            content.replaceChildren()
        },
    }
}
