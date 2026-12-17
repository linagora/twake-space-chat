export interface Contact {
  userId: string
  displayName: string
  firstName: string | null
  lastName: string | null
  emails: readonly string[]
  phones: readonly string[]
  avatarUrl: string | null
  contactId?: string
}

export type InvitationStatus = 'pending' | 'accepted' | 'expired'

export interface SentInvitation {
  id: string
  recipient: string
  medium: InvitationMedium
  status: InvitationStatus
}

export type InvitationMedium = 'email' | 'msisdn'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9 ().-]{6,}$/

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
