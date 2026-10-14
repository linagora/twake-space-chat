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

/**
 * People A to Z under their first letter, as the Create page lists them
 * (Dxxx); names starting with something else than a letter go under « # »,
 * last.
 */
export function groupByInitial<T extends { displayName: string }>(
  people: readonly T[]
): { letter: string; people: T[] }[] {
  const key = (person: T): string => {
    const first = person.displayName
      .trim()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .charAt(0)
      .toUpperCase()
    return /\p{L}/u.test(first) ? first : '#'
  }
  const groups = new Map<string, T[]>()
  for (const person of [...people].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, {
      sensitivity: 'base'
    })
  )) {
    groups.set(key(person), [...(groups.get(key(person)) ?? []), person])
  }
  return [...groups]
    .map(([letter, inGroup]) => ({ letter, people: inGroup }))
    .sort((a, b) =>
      a.letter === '#'
        ? 1
        : b.letter === '#'
          ? -1
          : a.letter.localeCompare(b.letter)
    )
}
