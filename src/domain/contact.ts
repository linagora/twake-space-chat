export interface Contact {
  /** Matrix id. */
  userId: string
  displayName: string
  firstName: string | null
  lastName: string | null
  emails: readonly string[]
  phones: readonly string[]
  avatarUrl: string | null
  /**
   * Its id in the address book of the user, when they added the person
   * themselves: what removes them. Absent for the people of the organisation.
   */
  contactId?: string
}

/** What became of an invitation: waiting, taken up, or out of time. */
export type InvitationStatus = 'pending' | 'accepted' | 'expired'

/** An invitation the user sent, with ToM's word on it. */
export interface SentInvitation {
  id: string
  /** The e-mail address or the phone number invited. */
  recipient: string
  medium: InvitationMedium
  status: InvitationStatus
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
