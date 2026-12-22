import { leadingEmoji } from './jumboEmoji'

export function nonBlank(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}

const BIDI_OVERRIDES = /[‪-‮⁦-⁩]/g

export function stripBidi(text: string): string {
  return text.replace(BIDI_OVERRIDES, '')
}

export const MAX_STATUS_LENGTH = 60

export function normalizeStatus(text: string | null): string | null {
  return nonBlank((text ?? '').trim().slice(0, MAX_STATUS_LENGTH))
}

export const MAX_NAME_LENGTH = 100

export function isNameTooLong(name: string): boolean {
  return name.trim().length > MAX_NAME_LENGTH
}

export const STATUS_PRESETS = [
  'available',
  'away',
  'dnd',
  'vacation',
  'offline'
] as const
export type StatusPreset = (typeof STATUS_PRESETS)[number]

export function presenceOfPreset(
  preset: StatusPreset
): 'online' | 'unavailable' | 'offline' {
  if (preset === 'available') return 'online'
  return preset === 'offline' ? 'offline' : 'unavailable'
}

export function splitStatusEmoji(text: string): {
  emoji: string | null
  text: string
} {
  const emoji = leadingEmoji(text)
  return emoji === null
    ? { emoji: null, text }
    : { emoji, text: text.slice(emoji.length).trim() }
}
