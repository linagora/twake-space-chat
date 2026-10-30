// Writes src/domain/emojiVersions.json: the Unicode emoji version of every
// emoji newer than Emoji 11, by its oldest form (older ones are always offered; skin tones and
// FE0F left out, as the app does when it looks one up), and one coloured
// sample emoji per version from Emoji 11 on (the canary) for the canvas test.
// Run it after an update of emojibase-data: `node scripts/gen-emoji-versions.mjs`
// (`--stdout` prints it instead; a test compares it with the file).
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const MIN = 12 // the versions listed
const CANARY = 11 // the first sample, drawn by every device that draws emojis

function buildEmojiVersions() {
  const byVersion = require('emojibase-data/versions/emoji.json')
  const data = require('emojibase-data/en/data.json')
  // The oldest version of each key: the skin tones of an old emoji came later
  // (💏 is Emoji 2, its tones 13.1), and the emoji must not take their version.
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
      Array.from(emoji).length === 1 // one code point: an emoji by default, no FE0F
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
