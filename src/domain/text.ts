import { leadingEmoji } from './jumboEmoji'

/** The text trimmed, null when it is empty: what the user can send or name. */
export function nonBlank(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}

/** U+202A-U+202E and U+2066-U+2069: they reorder the text around them. */
const BIDI_OVERRIDES = /[‪-‮⁦-⁩]/g

/** The text without the characters that make a file or a name read backwards. */
export function stripBidi(text: string): string {
  return text.replace(BIDI_OVERRIDES, '')
}

/**
 * A status longer than this is cut: it lives on one line beside a name
 * (D624). The field of the status takes no more; a paste or another client
 * is cut by `normalizeStatus`.
 */
export const MAX_STATUS_LENGTH = 60

/** The status as it is kept: cut to one line, null when blank (clears it). */
export function normalizeStatus(text: string | null): string | null {
  return nonBlank((text ?? '').trim().slice(0, MAX_STATUS_LENGTH))
}

/** Characters of a name the user types: their own, a contact, a room (D351). */
export const MAX_NAME_LENGTH = 100

/** True when the name, trimmed, is longer than `MAX_NAME_LENGTH`. */
export function isNameTooLong(name: string): boolean {
  return name.trim().length > MAX_NAME_LENGTH
}

/** The presets of the status picker (D439): who the user says they are. */
export const STATUS_PRESETS = [
  'available',
  'away',
  'dnd',
  'vacation',
  'offline'
] as const
export type StatusPreset = (typeof STATUS_PRESETS)[number]

/** Matrix presence of a preset: « Away », « Do not disturb » and « On holiday » share one. */
export function presenceOfPreset(
  preset: StatusPreset
): 'online' | 'unavailable' | 'offline' {
  if (preset === 'available') return 'online'
  return preset === 'offline' ? 'offline' : 'unavailable'
}

/**
 * A status starts with an emoji when its first grapheme is one (`🏖️ Off`):
 * the emoji is kept apart from the words that follow it.
 */
export function splitStatusEmoji(text: string): {
  emoji: string | null
  text: string
} {
  const emoji = leadingEmoji(text)
  return emoji === null
    ? { emoji: null, text }
    : { emoji, text: text.slice(emoji.length).trim() }
}
