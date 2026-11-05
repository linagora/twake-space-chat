import { type Contact } from './contact'

/** Past this, the link may be longer than a server takes: nobody is prefilled. */
export const MAX_PREFILLED_ATTENDEES = 50

export interface MeetingAttendees {
  emails: readonly string[]
  /** The other members left out of the form. */
  missingCount: number
}

/**
 * Who a meeting of a room invites: its other people, by the first address the
 * address book has for them. A bot is nobody to invite.
 */
export function pickAttendees(
  members: readonly { userId: string; isBot: boolean }[],
  addressBook: readonly Contact[],
  ownUserId: string
): MeetingAttendees {
  const people = members.filter(
    member => member.userId !== ownUserId && !member.isBot
  )
  const emailOf = new Map(
    addressBook.map(contact => [contact.userId, contact.emails.at(0)])
  )
  const emails = people.flatMap(({ userId }) => emailOf.get(userId) ?? [])
  return emails.length > MAX_PREFILLED_ATTENDEES
    ? { emails: [], missingCount: people.length }
    : { emails, missingCount: people.length - emails.length }
}

/** The page of Twake Calendar that opens its form for a new event. */
export function newEventUrl(
  calendarUrl: string,
  emails: readonly string[]
): string {
  const query = new URLSearchParams(
    emails.map(email => ['attendee', email])
  ).toString()
  return `${calendarUrl}/newEvent${query ? `?${query}` : ''}`
}
