/** An emoji and the name typed after « : » to find it (`smile` for 😄). */
export interface EmojiShortcode {
  shortcode: string
  emoji: string
}

/** Shortcode and emoji, in the order they are offered. */
export type ShortcodeTable = readonly (readonly [string, string])[]

// The favourites, written by hand: offered first, and the only names until
// the full set (`buildShortcodeTable`) is loaded
// prettier-ignore
const SHORTCODES: ShortcodeTable = [
  ['grinning', '😀'], ['smiley', '😃'], ['smile', '😄'], ['grin', '😁'],
  ['laughing', '😆'], ['sweat_smile', '😅'], ['joy', '😂'], ['rofl', '🤣'],
  ['slightly_smiling_face', '🙂'], ['upside_down_face', '🙃'],
  ['wink', '😉'], ['blush', '😊'], ['innocent', '😇'],
  ['heart_eyes', '😍'], ['kissing_heart', '😘'], ['sunglasses', '😎'],
  ['thinking', '🤔'], ['roll_eyes', '🙄'], ['open_mouth', '😮'],
  ['cry', '😢'], ['sob', '😭'], ['rage', '😡'], ['partying_face', '🥳'],
  ['sleeping', '😴'], ['exploding_head', '🤯'], ['grimacing', '😬'],
  ['hugs', '🤗'], ['saluting_face', '🫡'],
  ['thumbsup', '👍'], ['thumbsdown', '👎'], ['clap', '👏'],
  ['raised_hands', '🙌'], ['pray', '🙏'], ['muscle', '💪'], ['wave', '👋'],
  ['handshake', '🤝'], ['v', '✌️'], ['crossed_fingers', '🤞'],
  ['ok_hand', '👌'], ['eyes', '👀'], ['heart_hands', '🫶'],
  ['point_up', '☝️'], ['shrug', '🤷'], ['raising_hand', '🙋'],
  ['heart', '❤️'], ['orange_heart', '🧡'], ['yellow_heart', '💛'],
  ['green_heart', '💚'], ['blue_heart', '💙'], ['purple_heart', '💜'],
  ['fire', '🔥'], ['sparkles', '✨'], ['tada', '🎉'],
  ['white_check_mark', '✅'], ['x', '❌'], ['warning', '⚠️'],
  ['hundred', '💯'], ['star', '⭐'], ['rocket', '🚀'], ['bulb', '💡'],
  ['pushpin', '📌'], ['paperclip', '📎'], ['date', '📅'], ['coffee', '☕'],
  ['pizza', '🍕'], ['trophy', '🏆'], ['bug', '🐛'], ['lock', '🔒']
]

const LIMIT = 8

/**
 * The favourites, then every emoji of `emojis` (the order of the picker) with
 * its names in each source (emojibase-data `shortcodes/*.json`, keyed by
 * hexcode), a name taken once.
 */
export function buildShortcodeTable(
  emojis: readonly { hexcode: string; unicode: string }[],
  ...sources: readonly Record<string, string | readonly string[]>[]
): ShortcodeTable {
  const taken = new Set(SHORTCODES.map(([shortcode]) => shortcode))
  const table = [...SHORTCODES]
  for (const { hexcode, unicode } of emojis)
    for (const source of sources)
      for (const shortcode of [source[hexcode] ?? []].flat())
        if (!taken.has(shortcode)) {
          taken.add(shortcode)
          table.push([shortcode, unicode])
        }
  return table
}

/**
 * The emojis whose name holds `query`: the one it names first (`smile`
 * before `smiley`), then those it starts, then the others, in the order of
 * the table; each emoji once, under its best name; at most 8. Those `keep`
 * refuses (not drawn by the device) leave their slot to the next.
 */
export function matchEmojis(
  query: string,
  keep: (emoji: string) => boolean = () => true,
  table: ShortcodeTable = SHORTCODES
): EmojiShortcode[] {
  const wanted = query.toLowerCase()
  if (wanted === '') return []
  const rank = (shortcode: string): number =>
    shortcode === wanted ? 0 : shortcode.startsWith(wanted) ? 1 : 2
  const seen = new Set<string>()
  return table
    .filter(([shortcode, emoji]) => shortcode.includes(wanted) && keep(emoji))
    .map(([shortcode, emoji]) => ({ shortcode, emoji }))
    .sort((a, b) => rank(a.shortcode) - rank(b.shortcode))
    .filter(({ emoji }) => !seen.has(emoji) && Boolean(seen.add(emoji)))
    .slice(0, LIMIT)
}

/**
 * The « :query » just before the caret: a « : » at the start of the text or
 * after a space, then a letter, then letters, digits, « _ », « + » or « - »
 * up to the caret. `start` is the index of the « : ». Null otherwise: « 12:30 »,
 * « http:// » and a « : » alone offer nothing.
 */
export function findEmojiQuery(
  text: string,
  caret: number
): { start: number; query: string } | null {
  const match = /(?:^|\s):([a-z][a-z0-9_+-]*)$/i.exec(text.slice(0, caret))
  if (!match) return null
  const query = match[1] ?? ''
  return { start: caret - query.length - 1, query }
}
