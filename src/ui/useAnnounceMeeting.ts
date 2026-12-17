import { useQueryClient } from '@tanstack/react-query'

import {
  type AnnouncedMeeting,
  announceMeeting,
  type CreatedMeeting
} from '@/domain/meeting'

import { useChatApp } from './chatAppContext'
import { readAddressBookOnce } from './queries'
import { useI18n } from './useI18n'

export function useAnnounceMeeting(
  send: (text: string, meeting: AnnouncedMeeting) => void
): (meeting: CreatedMeeting) => void {
  const { lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return created => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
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
