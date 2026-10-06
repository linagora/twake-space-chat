const KEY = 'twake-chat.recent-emojis'
const KEPT = 8

/**
 * The emojis the user reacted with lately, the last first, in the storage
 * of the browser: emojis only, nothing of the messages.
 */
export function readRecentEmojis(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed)
      ? parsed.filter((emoji): emoji is string => typeof emoji === 'string')
      : []
  } catch {
    return []
  }
}

export function rememberEmoji(emoji: string): void {
  const next = [emoji, ...readRecentEmojis().filter(kept => kept !== emoji)]
  try {
    localStorage.setItem(KEY, JSON.stringify(next.slice(0, KEPT)))
  } catch {
    // A blocked storage only loses the order of the reactions
  }
}

/** The quick reactions of a message: the recent ones, then the defaults. */
export function quickReactions(
  recent: readonly string[],
  defaults: readonly string[],
  count: number
): string[] {
  return [...new Set([...recent, ...defaults])].slice(0, count)
}
