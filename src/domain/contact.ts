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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readText(source: Record<string, unknown>, key: string): string | null {
  const value = source[key]
  return typeof value === 'string' && value !== '' ? value : null
}

function readTexts(source: Record<string, unknown>, key: string): string[] {
  const value = source[key]
  return Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === 'string' && item !== ''
      )
    : []
}

/**
 * A person as ToM describes them (`/lookup/match` and `/user_info`), null when
 * it does not even carry a Matrix id.
 */
export function parseContact(raw: unknown): Contact | null {
  if (!isRecord(raw)) return null
  const userId = readText(raw, 'uid') ?? readText(raw, 'address')
  if (userId === null) return null
  return {
    userId,
    displayName:
      readText(raw, 'display_name') ?? readText(raw, 'displayName') ?? userId,
    firstName: readText(raw, 'first_name') ?? readText(raw, 'givenName'),
    lastName: readText(raw, 'last_name') ?? readText(raw, 'sn'),
    emails: readTexts(raw, 'emails'),
    phones: readTexts(raw, 'phones'),
    avatarUrl: readText(raw, 'avatar_url')
  }
}

/** The people of a `/lookup/match` answer: active users first. */
export function parseContactMatches(raw: unknown): Contact[] {
  if (!isRecord(raw)) return []
  const list = (key: string): unknown[] =>
    Array.isArray(raw[key]) ? (raw[key] as unknown[]) : []
  return [...list('matches'), ...list('inactive_matches')]
    .map(parseContact)
    .filter((contact): contact is Contact => contact !== null)
}

/**
 * The address book of the user (`GET /_twake/addressbook`): their own
 * contacts and the people of the organisation, by name; one entry a person.
 */
export function parseAddressBook(raw: unknown): Contact[] {
  if (!isRecord(raw) || !Array.isArray(raw.contacts)) return []
  const byId = new Map<string, Contact>()
  for (const item of raw.contacts as unknown[]) {
    if (!isRecord(item)) continue
    const userId = readText(item, 'mxid')
    if (userId === null || byId.has(userId)) continue
    const mail = readText(item, 'mail')
    const mobile = readText(item, 'mobile')
    byId.set(userId, {
      userId,
      displayName:
        readText(item, 'display_name') ??
        readText(item, 'displayName') ??
        readText(item, 'cn') ??
        userId,
      firstName: readText(item, 'first_name') ?? readText(item, 'givenName'),
      lastName: readText(item, 'last_name') ?? readText(item, 'sn'),
      emails: readTexts(item, 'emails').length
        ? readTexts(item, 'emails')
        : mail
          ? [mail]
          : [],
      phones: readTexts(item, 'phones').length
        ? readTexts(item, 'phones')
        : mobile
          ? [mobile]
          : [],
      avatarUrl: readText(item, 'avatar_url')
    })
  }
  return [...byId.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName)
  )
}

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
