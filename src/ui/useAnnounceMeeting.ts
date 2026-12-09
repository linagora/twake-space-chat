import { useQueryClient } from '@tanstack/react-query'

import {
  type AnnouncedMeeting,
  announceMeeting,
  type CreatedMeeting
} from '@/domain/meeting'

import { useChatApp } from './chatAppContext'
import { readAddressBookOnce } from './queries'
import { useI18n } from './useI18n'

/**
 * What goes to the room once Calendar gave an event, created or picked: the
 * text every client reads, and the meeting itself, which Twake Chat draws as
 * a card (D769), its attendees by their Matrix id, never their address
 * (D775).
 *
 * How it works: reads the zone of the sender and the address book of ToM
 * (once, TanStack Query; no book, no ToM or ToM down, names nobody by an id,
 * and the room is told all the same), then calls `send`.
 *
 * Used by: useScheduleMeeting, usePickMeeting.
 */
export function useAnnounceMeeting(
  send: (text: string, meeting: AnnouncedMeeting) => void
): (meeting: CreatedMeeting) => void {
  const { lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return created => {
    // The zone of the sender, when Calendar names none it knows
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
    // The text needs the calculation of series: loaded now, not with the page
    const text = import('@/domain/meetingMessageText').then(module =>
      module.meetingMessageText(created, lang, timeZone)
    )
    void readAddressBookOnce(app, queryClient, accountKey)
      .catch(() => [])
      .then(async book => {
        send(await text, announceMeeting(created, book))
        return book
      })
  }
}
