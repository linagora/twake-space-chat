export interface Contact {
  /** Matrix id. */
  userId: string
  displayName: string
  firstName: string | null
  lastName: string | null
  emails: readonly string[]
  phones: readonly string[]
  avatarUrl: string | null
}

export type InvitationMedium = 'email' | 'msisdn'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9 ().-]{6,}$/

/** What the user typed to invite someone, as ToM wants it. Null if neither. */
export function parseInvitationTarget(
  input: string
): { contact: string; medium: InvitationMedium } | null {
  const value = input.trim()
  if (EMAIL_PATTERN.test(value)) return { contact: value, medium: 'email' }
  if (PHONE_PATTERN.test(value)) {
    return { contact: value.replace(/[ ().-]/g, ''), medium: 'msisdn' }
  }
  return null
}
