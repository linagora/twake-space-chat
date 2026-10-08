import { type Contact } from '@/domain/contact'
import { isRecord, readText, readTexts } from '@/domain/json'

interface Fallbacks {
  name: string | null
  email: string | null
  phone: string | null
}

function toContact(
  raw: Record<string, unknown>,
  userId: string,
  fallbacks: Fallbacks
): Contact {
  const emails = readTexts(raw, 'emails')
  const phones = readTexts(raw, 'phones')
  return {
    userId,
    displayName:
      readText(raw, 'display_name') ??
      readText(raw, 'displayName') ??
      fallbacks.name ??
      userId,
    firstName: readText(raw, 'first_name') ?? readText(raw, 'givenName'),
    lastName: readText(raw, 'last_name') ?? readText(raw, 'sn'),
    emails: emails.length || !fallbacks.email ? emails : [fallbacks.email],
    phones: phones.length || !fallbacks.phone ? phones : [fallbacks.phone],
    avatarUrl: readText(raw, 'avatar_url')
  }
}

/**
 * A person as ToM describes them (`/lookup/match` and `/user_info`), null when
 * it does not even carry a Matrix id.
 */
export function parseContact(raw: unknown): Contact | null {
  if (!isRecord(raw)) return null
  const userId = readText(raw, 'uid') ?? readText(raw, 'address')
  if (userId === null) return null
  return toContact(raw, userId, { name: null, email: null, phone: null })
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
    byId.set(
      userId,
      toContact(item, userId, {
        name: readText(item, 'cn'),
        email: readText(item, 'mail'),
        phone: readText(item, 'mobile')
      })
    )
  }
  return [...byId.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName)
  )
}
