import table from './emojiVersions.json'

const NEWER = new Map<string, number>(
  Object.entries(table.versions).flatMap(([version, hexcodes]) =>
    hexcodes.split(' ').map(hexcode => [hexcode, Number(version)] as const)
  )
)

export const EMOJI_SAMPLES: readonly (readonly [number, string])[] =
  Object.entries(table.samples)
    .map(([version, emoji]) => [Number(version), emoji] as const)
    .sort((a, b) => a[0] - b[0])

function key(emoji: string): string {
  return Array.from(emoji, char => char.codePointAt(0) ?? 0)
    .filter(code => code !== 0xfe0f && (code < 0x1f3fb || code > 0x1f3ff))
    .map(code => code.toString(16).toUpperCase())
    .join('-')
}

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

export function newestDrawnVersion(draws: (sample: string) => boolean): number {
  let max = 0
  for (const [version, sample] of EMOJI_SAMPLES) {
    if (!draws(sample)) return max === 0 ? Infinity : max
    max = version
  }
  return max
}

export function hasInk(pixels: ArrayLike<number>): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if ((pixels[i] ?? 0) > 128) return true
  }
  return false
}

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

export function isDrawn(
  sample: ArrayLike<number>,
  blank: ArrayLike<number>
): boolean {
  if (hasColour(sample)) return true
  if (!hasInk(sample)) return false
  return !Array.from(sample).every((value, at) => value === blank[at])
}
