/**
 * The class that gives a name its capital (the rule is in `app/theme.ts`,
 * D209). A Matrix id (`@person`, `!room`, `#alias`), a file name or an
 * e-mail is no name: left as it is (D383, D632).
 *
 * Used by: RoomRow, MessageBubble, ReactionChips, RoomMembers, ContactRow,
 * ChatRows, PinnedView.
 */
export function capitalisedName(name: string): string | undefined {
  return /^[@!#]/.test(name) ? undefined : 'capitalised-name'
}
