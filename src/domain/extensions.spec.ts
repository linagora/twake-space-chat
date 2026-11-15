import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { PERSONALIZED_TYPE, STORAGE_KEYS } from './extensions'

const SRC = join(__dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) && !/\.(spec|d)\.tsx?$/.test(name) ? [path] : []
  })
}

describe('the registry of extensions', () => {
  const files = sources(SRC).filter(path => !path.endsWith('extensions.ts'))

  it('is the only place that names a Twake or MSC type', () => {
    const found = files.flatMap(path =>
      (
        readFileSync(path, 'utf8').match(
          /['"](app\.twake\.[\w.]+|org\.matrix\.msc[\w.]+)/g
        ) ?? []
      ).map(literal => `${path.slice(SRC.length)}: ${literal}`)
    )
    // The Simplified Sliding Sync flag is read from the homeserver, not ours
    expect(found.filter(f => !f.includes('simplified_msc3575'))).toEqual([])
  })

  it('declares every key of the browser storage', () => {
    const declared = new Set<string>(Object.values(STORAGE_KEYS))
    const found = files.flatMap(
      path => readFileSync(path, 'utf8').match(/'twake-chat\.[\w:.-]+'/g) ?? []
    )
    expect(found.filter(f => !declared.has(f.slice(1, -1)))).toEqual([])
  })

  it('names the account data of the steps of the first-run dialog seen', () => {
    // Matrix spec (D418): ours go under app.twake.*; ToM has no write endpoint
    expect(PERSONALIZED_TYPE).toBe('app.twake.chat.personalized')
  })
})
