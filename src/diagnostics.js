import { FreetimeCore } from './core.js'

export const FreetimeModule = Object.freeze({
    Core: 'core',
    Browser: 'browser',
    Design: 'design',
    Donations: 'donations',
    FreetimeWarn: 'freetime-warn',
    Games: 'games',
    Notifications: 'notifications',
    Store: 'store',
    Updater: 'updater',
})
export const FreetimeModuleStatus = Object.freeze({
    Available: 'Available',
    Unavailable: 'Unavailable',
    Unknown: 'Unknown',
})
export const FreetimePlatform = Object.freeze({
    Browser: 'Browser',
    Desktop: 'Desktop',
    JavaScript: 'JavaScript',
})
const platform = globalThis.process?.versions?.electron
    ? FreetimePlatform.Desktop
    : typeof globalThis.document !== 'undefined'
      ? FreetimePlatform.Browser
      : FreetimePlatform.JavaScript

export const FreetimeDiagnostics = Object.freeze({
    platform,
    createReport(statuses = new Map()) {
        const modules = Object.values(FreetimeModule)
        for (const [id, status] of statuses) {
            if (!modules.includes(id))
                throw new TypeError('Unsupported Freetime module ID')
            if (!Object.values(FreetimeModuleStatus).includes(status))
                throw new TypeError('Unsupported Freetime module status')
        }
        return [
            'freetime-diagnostics: 1',
            `sdk-version: ${FreetimeCore.SDK_VERSION}`,
            `platform: ${platform}`,
            ...modules.map(
                (id) =>
                    `module.${id}: ${statuses.get(id) ?? FreetimeModuleStatus.Unknown}`
            ),
            '',
        ].join('\n')
    },
})
