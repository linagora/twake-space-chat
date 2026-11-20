// Local design system: whether a key is pressed with a command modifier.

/**
 * True when Alt (⌥), Ctrl or ⌘ is held: the key is then a shortcut of the
 * page (Settings › Shortcuts: Alt+↑/↓ move between rooms), never an arrow
 * step of a list (nor Home or End: Ctrl+End is no list key either), so the
 * list leaves it alone and does not take it
 * (`preventDefault`), and the listener of the page still acts on it. Shift
 * is no command modifier: it extends a selection.
 *
 * Used by: Timeline, useRovingFocus (SpaceTree), Composer, useSuggestions,
 * VoicePlayer, EmojiPicker, MessageToolbar, FormatToolbar.
 */
export const hasCommandModifier = (event: {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
}): boolean => event.altKey || event.ctrlKey || event.metaKey
