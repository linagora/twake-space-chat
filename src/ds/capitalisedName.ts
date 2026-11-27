/**
 * The class that gives a name its capital (the rule is in `app/theme.ts`,
 * D209). A Matrix id (`@person`, `!room`, `#alias`), a file name or an
 * e-mail is no name: left as it is (D383, D632).
 *
 * Used by: RoomRow, MessageBubble, ReactionChips, RoomMembers, ContactRow,
 * ChatRows, PinnedView, ActivityItem, capitalisedText.
 */
export function capitalisedName(name: string): string | undefined {
  return /^[@!#]/.test(name) ? undefined : 'capitalised-name'
}

/**
 * A name as the screen shows it, for a text that leaves the page, where the
 * class cannot follow: the same capital, on the first letter, punctuation
 * before it skipped as `::first-letter` does.
 *
 * Used by: useCreateTask (the author in the description of a task).
 */
export function capitalisedText(name: string): string {
  if (!capitalisedName(name)) return name
  return name.replace(/^\p{P}*\p{L}/u, start => start.toUpperCase())
}
