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
 * allowed from there. A flag (a pair of regional indicators) needs `flags`:
 * Windows draws it as two letters.
 */
export function isEmojiDrawable(
  emoji: string,
  max = Infinity,
  flags = true
): boolean {
  if (!flags && /[\u{1F1E6}-\u{1F1FF}]/u.test(emoji)) return false
  const version = NEWER.get(key(emoji))
  if (version === undefined) return true
  return Number.isInteger(version) ? version <= max : Math.floor(version) < max
}

/**
 * The newest version whose sample is drawn, the samples tried in order. The
 * oldest one is drawn by every device that draws emojis: when it is not (a
 * blank or noisy readback), the test cannot tell and nothing is hidden.
 */
export function newestDrawnVersion(draws: (sample: string) => boolean): number {
  let max = 0
  for (const [version, sample] of EMOJI_SAMPLES) {
    if (!draws(sample)) return max === 0 ? Infinity : max
    max = version
  }
  return max
}

/** Whether the pixels (RGBA) hold an opaque one. */
export function hasInk(pixels: ArrayLike<number>): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if ((pixels[i] ?? 0) > 128) return true
  }
  return false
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

/**
 * Whether a sample is drawn: with a colour, or with ink that differs from
 * `blank`, what the device draws for an unassigned code point. So a real
 * monochrome glyph is kept and the box of a missing one is not.
 */
export function isDrawn(
  sample: ArrayLike<number>,
  blank: ArrayLike<number>
): boolean {
  if (hasColour(sample)) return true
  if (!hasInk(sample)) return false
  return !Array.from(sample).every((value, at) => value === blank[at])
}
