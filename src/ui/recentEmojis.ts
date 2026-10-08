import { readStringList, writeStringList } from './storedList'

const KEY = 'twake-chat.recent-emojis'
const KEPT = 8

/**
 * The emojis the user reacted with lately, the last first, in the storage
 * of the browser: emojis only, nothing of the messages.
 */
export function readRecentEmojis(): string[] {
  return readStringList(localStorage, KEY)
}

export function rememberEmoji(emoji: string): void {
  const next = [emoji, ...readRecentEmojis().filter(kept => kept !== emoji)]
  // A blocked storage only loses the order of the reactions
  writeStringList(localStorage, KEY, next.slice(0, KEPT))
}

/** The quick reactions of a message: the recent ones, then the defaults. */
export function quickReactions(
  recent: readonly string[],
  defaults: readonly string[],
  count: number
): string[] {
  return [...new Set([...recent, ...defaults])].slice(0, count)
}
