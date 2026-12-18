import { STORAGE_KEYS } from '@/domain/extensions'
import { bareEmoji } from '@/domain/message'

import { readStringList, writeStringList } from './storedList'

const KEY = STORAGE_KEYS.recentEmojis
const KEPT = 8

export function readRecentEmojis(): string[] {
  return readStringList(localStorage, KEY)
}

export function rememberEmoji(emoji: string): void {
  const next = [
    emoji,
    ...readRecentEmojis().filter(kept => bareEmoji(kept) !== bareEmoji(emoji))
  ]
  writeStringList(localStorage, KEY, next.slice(0, KEPT))
}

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
