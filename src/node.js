import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { FreetimePreferences as PortablePreferences } from './core.js'

export * from '../index.js'

export class FreetimePreferences extends PortablePreferences {
    constructor({ file, storage } = {}) {
        if (file !== undefined && storage !== undefined)
            throw new TypeError('Choose either file or storage')
        super({
            storage: file === undefined ? storage : fileStorage(resolve(file)),
        })
    }
}

function fileStorage(file) {
    return {
        read() {
            try {
                return JSON.parse(readFileSync(file, 'utf8'))
            } catch (error) {
                if (error.code === 'ENOENT') return undefined
                throw error
            }
        },
        write(state) {
            const temporary = `${file}.${randomUUID()}.tmp`
            writeFileSync(temporary, JSON.stringify(state), {
                flag: 'wx',
                mode: 0o600,
            })
            try {
                renameSync(temporary, file)
            } finally {
                rmSync(temporary, { force: true })
            }
        },
        reset: () => rmSync(file, { force: true }),
    }
}
