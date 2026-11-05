import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'
import {
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  Typography
} from '@linagora/twake-mui'

import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { pinnedLink } from './pinnedLink'
import { pinsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Every pinned message of a room, each in full (author, date, whole text),
 * in the side pane: what the pinned bar opens when several are pinned
 * (Dxxx). A click shows the message in the conversation.
 */
export function PinnedView({
  roomId,
  onBack,
  onShown
}: {
  roomId: string
  onBack: () => void
  /** A message opened: the pane gives way to the conversation. */
  onShown: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  const messages = pins?.messages ?? []

  return (
    <DetailPage
      data-testid="info-panel"
      isInScroller
      header={
        <PaneHeader
          level={1}
          focusKey={roomId}
          title={t('chat.pinnedAll')}
          navigation={
            <IconAction
              label={t('common.back')}
              data-testid="pinned-view-back"
              onClick={onBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      }
    >
      <Stack paddingX={2} paddingY={1} data-testid="pinned-view">
        <List>
          {messages.map(message => (
            <ListItem key={message.id} disablePadding divider>
              <ListItemButton
                alignItems="flex-start"
                data-testid="pinned-view-item"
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
                <ListItemAvatar>
                  <PersonAvatar
                    name={message.senderName}
                    mxcUrl={message.senderAvatarUrl}
                    size={32}
                  />
                </ListItemAvatar>
                <Stack gap={0.5} grow>
                  <Typography variant="caption" color="text.secondary">
                    {`${message.senderName} · ${formatDay(
                      message.sentAt,
                      Date.now(),
                      lang
                    )} ${formatTime(message.sentAt, lang, clock)}`}
                  </Typography>
                  {/* The whole text, line by line, not its first line */}
                  {message.attachment ? (
                    <Typography variant="body2">
                      {message.attachment.name}
                    </Typography>
                  ) : (
                    message.text.split('\n').map((line, index) => (
                      <Typography key={index} variant="body2">
                        <InlineMarkdown text={line} />
                      </Typography>
                    ))
                  )}
                </Stack>
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </Stack>
    </DetailPage>
  )
}
