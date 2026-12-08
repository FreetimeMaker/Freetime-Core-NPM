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
