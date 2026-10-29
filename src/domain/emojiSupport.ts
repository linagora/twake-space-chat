import table from './emojiVersions.json'

/** The Unicode emoji version of each emoji newer than Emoji 11. */
const NEWER = new Map<string, number>(
  Object.entries(table.versions).flatMap(([version, hexcodes]) =>
    hexcodes.split(' ').map(hexcode => [hexcode, Number(version)] as const)
  )
)

/** One coloured emoji per version, the oldest first: [11, '🥰'], [12, '🥱']… */
export const EMOJI_SAMPLES: readonly (readonly [number, string])[] =
  Object.entries(table.samples)
    .map(([version, emoji]) => [Number(version), emoji] as const)
    .sort((a, b) => a[0] - b[0])

/** `1F44D-FE0F` and `1F44D` are one emoji, and so are the skin tones of it. */
function key(emoji: string): string {
  return Array.from(emoji, char => char.codePointAt(0) ?? 0)
    .filter(code => code !== 0xfe0f && (code < 0x1f3fb || code > 0x1f3ff))
    .map(code => code.toString(16).toUpperCase())
    .join('-')
}

/**
 * Whether a device that draws the emojis up to `max` draws this one. The
 * emojis of Emoji 11 and before always are. A version « N.1 » only has ZWJ
 * sequences, which a font draws once it knows the emojis of N + 1: they are
 * allowed from there.
 */
export function isEmojiDrawable(emoji: string, max: number): boolean {
  const version = NEWER.get(key(emoji))
  if (version === undefined) return true
  return Number.isInteger(version) ? version <= max : Math.floor(version) < max
}

/** The newest version whose sample is drawn, the samples tried in order. */
export function newestDrawnVersion(draws: (sample: string) => boolean): number {
  let max = 0
  for (const [version, sample] of EMOJI_SAMPLES) {
    if (!draws(sample)) break
    max = version
  }
  return max
}

/**
 * Whether the pixels (RGBA) of a drawn emoji hold a colour. A missing glyph
 * is a box in the colour of the text: grey levels only. (Its width is no
 * proof: a font may give the box the width of an emoji.)
 */
export function hasColour(pixels: ArrayLike<number>): boolean {
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i] ?? 0
    const g = pixels[i + 1] ?? 0
    const b = pixels[i + 2] ?? 0
    if (
      (pixels[i + 3] ?? 0) > 128 &&
      Math.max(r, g, b) - Math.min(r, g, b) > 32
    )
      return true
  }
  return false
}
