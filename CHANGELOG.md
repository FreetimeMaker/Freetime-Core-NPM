# Changelog

## 2.0.0

### Removed

- Removed the Luma Games module and its public exports. The Luma Store and updaters are unchanged.

## 1.1.0

This release aligns the JavaScript SDK with the shared features introduced in Freetime Core 4.2.0. The npm package and upstream SDK use separate version numbers.

### Added

- Local diagnostic reports with the SDK version, a coarse platform label, and explicitly supplied module statuses. Reports are never uploaded automatically.
- Web Components for loading, empty, offline, and error states, with host-provided text and actions.
- Adaptive navigation that switches between a bottom bar, rail, and drawer at 600 and 840 CSS pixels. Selection uses stable destination IDs.
- An embedded browser view with loading feedback, timeouts, retry, and an external link. Desktop hosts can supply a native loading and progress adapter; sandboxed iframes cannot reliably report cross-origin errors, progress, or navigation history.

### Changed

- Changelog notifications now require a newer release and non-blank release notes.
- Developer blog notifications fetch full text only at delivery time and fall back to the headline if the detail request fails.

## 1.0.0

- Initial JavaScript SDK for browsers and Node.js, with preferences, Store and Games APIs, browser routing, donations, warnings, and notification polling and delivery.
- Added Material and Liquid Glass web surfaces, a sandboxed embedded browser, and manifest-based update checks for Electron on Windows, macOS, and Linux. Android update checks remain separate.
