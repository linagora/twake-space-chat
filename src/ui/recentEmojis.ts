import { bareEmoji } from '@/domain/message'

import { isDrawable } from './emojiSupport'
import { readStringList, writeStringList } from './storedList'

const KEY = 'twake-chat.recent-emojis'
const KEPT = 8

/**
 * The emojis the user reacted with lately, the last first, in the storage
 * of the browser: emojis only, nothing of the messages.
 */
export function readRecentEmojis(): string[] {
  return readStringList(localStorage, KEY).filter(isDrawable)
}

export function rememberEmoji(emoji: string): void {
  const next = [
    emoji,
    ...readRecentEmojis().filter(kept => bareEmoji(kept) !== bareEmoji(emoji))
  ]
  // A blocked storage only loses the order of the reactions
  writeStringList(localStorage, KEY, next.slice(0, KEPT))
}

/** The quick reactions of a message: the recent ones, then the defaults, once each. */
export function quickReactions(
  recent: readonly string[],
  defaults: readonly string[],
  count: number
): string[] {
  const seen = new Set<string>()
  return [...recent, ...defaults]
    .filter(emoji => !seen.has(bareEmoji(emoji)) && seen.add(bareEmoji(emoji)))
    .slice(0, count)
}
