# Freetime Core for JavaScript

Cross-platform JavaScript port of [Freetime Core](https://github.com/FreetimeMaker/Freetime-Core), based on upstream SDK 4.2.0 ([source revision](https://github.com/FreetimeMaker/Freetime-Core/tree/09ed762aad52205e4260159fc71c369584004cd9)). Uses ES modules with no runtime dependencies. The Node.js entry point requires Node.js 22 or newer.

## Usage

```js
import { LumaStoreClient, LumaUpdater } from 'freetime-core'

const store = new LumaStoreClient()
const apps = await store.listApps('Example', undefined, 'android')
const app = apps.find(({ packageName }) => packageName === 'org.example.app')
if (app) {
    const result = await new LumaUpdater(store).check(
        app.id,
        'org.example.app',
        100
    )
    console.log(result)
}
```

These calls query the public Luma Store API without an account or API key. The updater checks metadata only; it does not download or install APKs. API errors reject the promise rather than reporting that the app is up to date. Version codes use JavaScript safe integers.

## Platform support

Browser-aware bundlers select the portable entry point automatically. Browser-native ESM can load the package's `index.js` through an import map. This entry point does not import Node.js built-ins. The Store client requires Fetch and Web Streams; direct browser requests also depend on the API's CORS policy.

For browser persistence, pass `webPreferencesStorage(window.localStorage)` as the `storage` option to `FreetimePreferences`. Other hosts can supply synchronous `read`, `write` and `reset` methods. Electron can use the portable entry point in its renderer and the Node.js entry point in its main process.

## Ported APIs

- **Core:** SDK metadata, result objects and `FreetimePreferences`. Preferences are in-memory by default. On Node.js, use `new FreetimePreferences({ file: './preferences.json' })` for synchronous JSON persistence. The parent directory must exist; concurrent updates across processes are not coordinated.
- **Design logic:** `resolveTheme` selects system, light, dark, OLED or time-based mode and preserves the navigation glass toggle. The host renders the theme.
- **Store and Updater:** public catalog, app details, ratings and Android version-code comparisons. Use `new LumaStoreClient({ fetch })` to inject a transport for tests. `AppUpdater` accepts a source implementing `latestRelease(appId)`.
- **Browser:** validates URLs and routes them with `FreetimeBrowser.open(url, options, openInApp)`. Supply `options.openExternal` for external browsing; the library does not spawn a browser. Adapters may be asynchronous and should throw on failure; the browser returns a `FreetimeResult`.
- **Donations:** link and wallet objects, wallet URIs and QR payloads. The host handles clipboard access, wallet launching and QR encoding.
- **FreetimeWarn:** warning visibility and acknowledgement. Supply a shared `Map` or a synchronous adapter with `get`, `set` and `delete` to share acknowledgements between instances. The default is per-instance memory.
- **Games:** `LumaGames` delegates to the host's `forGame(gameId)` backend. Authentication, player scoping and service operations belong to that backend.

- **Notification sources:** `fetchNotificationEntries` reads and normalizes GitHub releases, F-Droid package versions and developer blog feeds. Configure the source with `type: 'github'`, `'fdroid'` or `'developerBlog'`.

## Development

Run `npm test` for the offline test suite.

Licensed under GPL-3.0; see [LICENSE](LICENSE).

## Notification polling and delivery

```js
import {
    browserNotificationPoster,
    FreetimeNotifications,
    notificationStorage,
} from 'freetime-core'

const poster = browserNotificationPoster()
const notifications = new FreetimeNotifications({
    sources: [
        { type: 'github', owner: 'FreetimeMaker', repository: 'Freetime-Core' },
    ],
    installedVersionName: '4.1.0',
    store: notificationStorage(window.localStorage),
    poster,
})

// In a user-initiated button click handler:
await poster.requestPermission()
notifications.start()
```

`start()` checks immediately, then every six hours by default. `checkNow()` returns a check summary; `stop()` cancels future checks, not a check already in flight. The first successful check records a silent baseline unless `notifyOnFirstCheck` is enabled. Seen IDs are stored independently per source and category, up to 500 per group. Run one poller per store; concurrent instances or tabs do not coordinate writes. The default store is in-memory. A persistent host store can implement `get(key)` and `set(key, ids)`.

For Electron or another desktop host, supply a `poster` with `hasPermission()` and `post({ key, category, sourceId, entry })`; return `true` from `post` only after successful delivery. On the web, a service-worker registration can be supplied to `browserNotificationPoster` for notification display. The timer itself requires a running page or desktop process; it does not run after exit. Browser permission, secure-context requirements and source CORS still apply.

## Material and Liquid Glass Web Components

Call `registerFreetimeComponents()` in the browser or Electron renderer and use:

```html
<freetime-theme mode="AUTO_TIME">
    <freetime-surface>Material content</freetime-surface>
    <freetime-surface glass>Optional glass content</freetime-surface>
    <freetime-navigation label="Main navigation">
        <a href="/" aria-current="page">Home</a>
        <a href="/settings">Settings</a>
        <button slot="search" type="button">Search</button>
    </freetime-navigation>
</freetime-theme>
```

The theme defaults to glass only for floating navigation; use `solid-navigation` on the theme or `solid` on individual navigation elements for the Material fallback. The `glass` attribute on a surface opts in separately. These components are web counterparts, not a complete reproduction of every Compose template, screen or native system integration.

## Electron desktop update checks

Use the updater from the Electron main process. It defaults to `process.platform`, `process.arch` and the `stable` channel. Host an HTTPS manifest for each platform and architecture you ship, including Windows, macOS and Linux.

```js
import { app } from 'electron'
import { ElectronManifestReleaseSource, ElectronUpdater } from 'freetime-core'

const source = new ElectronManifestReleaseSource(
    'https://example.org/releases/'
)
const result = await new ElectronUpdater(source).check({
    appId: 'example',
    installedVersion: app.getVersion(),
})
```

For macOS ARM64, this reads `stable/darwin/arm64.json`:

```json
{
    "appId": "example",
    "platform": "darwin",
    "arch": "arm64",
    "channel": "stable",
    "version": "2.1.0"
}
```

The manifest must match the requested app, platform, architecture and channel. There is no fallback to another target. This is a metadata check, not a replacement for an installer or Electron's native update delivery. Android update checks remain separate.

`createEmbeddedPanel(url, options)` returns a sandboxed `iframe` in browsers and Electron renderers. Scripts are off by default. The exact-host allowlist checks only the initial URL, not redirects or subsequent navigations inside the frame. Sites may refuse framing.

### Shared status, adaptive navigation and browser views

After `registerFreetimeComponents()`, use `<freetime-status status="Offline">` (also `Loading`, `Empty` and `Error`) with host-owned default text and optional `title` and `action` slots. Set `freetime-adaptive-navigation.destinations` to an array of `{ id, label }` and use its `selected-id` attribute. Handle `destination-select` to navigate and update the selected ID. The layout switches at 600 and 840 CSS pixels without remounting the slotted content.

`createBrowserView(url, options)` returns `{ element, retry, dispose }`, with loading state, retry, timeouts and an external link. Call `dispose()` when removing the view. The default sandboxed iframe cannot observe cross-origin HTTP failures, progress, history or renderer crashes reliably. Desktop hosts can supply a synchronous `mount(container, url, { loaded, failed, progress })` adapter that returns a cleanup function and reports native events. Native history and renderer recovery belong to that host adapter.
