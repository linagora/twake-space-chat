import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const MIN = 12
const CANARY = 11

function buildEmojiVersions() {
  const byVersion = require('emojibase-data/versions/emoji.json')
  const data = require('emojibase-data/en/data.json')
  const oldest = new Map()
  for (const [version, hexcodes] of Object.entries(byVersion)) {
    for (const hexcode of hexcodes) {
      const key = hexcode
        .replace(/-(FE0F|1F3F[B-F])/g, '')
        .replace(/^1F3F[B-F]-?/, '')
      if (!oldest.has(key) || Number(version) < Number(oldest.get(key)))
        oldest.set(key, version)
    }
  }
  const versions = {}
  for (const version of Object.keys(byVersion)) {
    if (Number(version) < MIN) continue
    versions[version] = [...oldest]
      .filter(([, first]) => first === version)
      .map(([key]) => key)
      .join(' ')
  }
  const samples = {}
  for (const entry of data) {
    const { version, emoji } = entry
    if (
      Number.isInteger(version) &&
      version >= CANARY &&
      !(version in samples) &&
      entry.group !== undefined &&
      entry.group !== 9 &&
      Array.from(emoji).length === 1
    ) {
      samples[version] = emoji
    }
  }
  return { samples, versions }
}

const json = JSON.stringify(buildEmojiVersions(), null, 2) + '\n'
if (process.argv.includes('--stdout')) {
  process.stdout.write(json)
} else {
  const out = new URL('../src/domain/emojiVersions.json', import.meta.url)
  writeFileSync(out, json)
  // eslint-disable-next-line no-console
  console.log(`wrote ${out.pathname} (${json.length} bytes)`)
}
