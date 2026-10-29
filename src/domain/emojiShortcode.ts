/** An emoji and the name typed after « : » to find it (`smile` for 😄). */
export interface EmojiShortcode {
  shortcode: string
  emoji: string
}

// ponytail: the names of gemoji (GitHub, Slack) for the emojis of the picker
// and a few more, written by hand; the full set (emojibase-data) when users
// ask for one
// prettier-ignore
const SHORTCODES: readonly (readonly [string, string])[] = [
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
 * The emojis whose name holds `query`: the one it names first (`smile`
 * before `smiley`), then those it starts, then the others, in the order of
 * the table; at most 8. Those `keep` refuses (not drawn by the device) leave
 * their slot to the next.
 */
export function matchEmojis(
  query: string,
  keep: (emoji: string) => boolean = () => true
): EmojiShortcode[] {
  const wanted = query.toLowerCase()
  if (wanted === '') return []
  const rank = (shortcode: string): number =>
    shortcode === wanted ? 0 : shortcode.startsWith(wanted) ? 1 : 2
  return SHORTCODES.filter(
    ([shortcode, emoji]) => shortcode.includes(wanted) && keep(emoji)
  )
    .map(([shortcode, emoji]) => ({ shortcode, emoji }))
    .sort((a, b) => rank(a.shortcode) - rank(b.shortcode))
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
