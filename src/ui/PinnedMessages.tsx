import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import {
  List,
  ListItem,
  ListItemButton,
  ListItemText
} from '@linagora/twake-mui'

import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The pinned messages of a room, in its info panel; a click shows one. */
export function PinnedMessages({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins } = useQuery({
    queryKey: ['pins', accountKey, roomId],
    queryFn: () => app.fetchPins(roomId)
  })
  if (!pins || pins.messages.length === 0) return null
  return (
    <>
      <SectionTitle>{t('info.pinned')}</SectionTitle>
      <List dense data-testid="pinned-messages">
        {pins.messages.map(message => (
          <ListItem key={message.id} disablePadding>
            <ListItemButton
              onClick={() => {
                setSearchParams({ event: message.id })
                app.trackUiAction({
                  name: 'pinned_message_opened',
                  roomId,
                  input: 'pointer'
                })
              }}
            >
              <ListItemText
                primary={message.attachment?.name ?? message.text}
                secondary={message.senderName}
                slotProps={{ primary: { noWrap: true } }}
              />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
    </>
  )
}
