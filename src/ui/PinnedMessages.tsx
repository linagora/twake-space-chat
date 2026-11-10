import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import {
  List,
  ListItem,
  ListItemButton,
  ListItemText
} from '@linagora/twake-mui'

import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { firstPreviewLine } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { PanelSurface, PanelTitle } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { pinnedLink } from './pinnedLink'
import { pinsQuery } from './queries'
import { useI18n } from './useI18n'

/** The pinned messages of a room, in its info panel; a click shows one. */
export function PinnedMessages({
  roomId,
  onShown
}: {
  roomId: string
  /** A message opened: the info panel gives way to the conversation. */
  onShown: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  if (!pins || pins.messages.length === 0) return null
  return (
    <PanelSurface isEdgeToEdge>
      <PanelTitle>{t('info.pinned')}</PanelTitle>
      <List dense disablePadding data-testid="pinned-messages">
        {pins.messages.map(message => (
          <ListItem key={message.id} disablePadding>
            <ListItemButton
              data-testid="pinned-message"
              onClick={() => {
                setSearchParams(pinnedLink(message))
                app.tracking.trackUiAction({
                  name: 'pinned_message_opened',
                  roomId,
                  input: 'pointer'
                })
                onShown()
              }}
            >
              <ListItemText
                primary={
                  message.attachment?.name ?? (
                    <InlineMarkdown text={firstPreviewLine(message.text)} />
                  )
                }
                secondary={message.senderName}
                slotProps={{ primary: { noWrap: true } }}
              />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
    </PanelSurface>
  )
}
