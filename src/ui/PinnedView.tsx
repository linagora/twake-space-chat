import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'
import { List, ListItem, ListItemButton, Typography } from '@linagora/twake-mui'

import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { Stack } from '@/ds/Stack/Stack'
import { capitalisedName } from '@/ds/capitalisedName'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { pinnedLink } from './pinnedLink'
import { pinsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Every pinned message of a room, each in full (author, whole text, then
 * date and time, in the order of a bubble), in the side pane: what the
 * pinned bar opens when several are pinned (D781, D647). A click shows the
 * message in the conversation. The rows come from `pinsQuery` (TanStack
 * Query). Used by: InfoPanel.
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
      {/* No side padding: the hover of a row reaches the edges of the pane,
          the padding of its button keeps the content inset */}
      <Stack paddingY={1} data-testid="pinned-view">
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
                {/* As far from the text as the button's own left padding
                    (2 units), the avatar's top on the author's line */}
                <Stack direction="row" gap={2} grow>
                  <PersonAvatar
                    name={message.senderName}
                    mxcUrl={message.senderAvatarUrl}
                    size={32}
                  />
                  {/* As a bubble: author, message, then when it was sent */}
                  <Stack gap={0.5} grow>
                    {/* The caption of twake-mui is the bubble author's
                        label/medium (500, 0.5px); a capital first (D209) */}
                    <Typography
                      variant="caption"
                      color="primary"
                      className={capitalisedName(message.senderName)}
                    >
                      {message.senderName}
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
                    <Typography variant="caption" color="text.secondary">
                      {`${formatDay(message.sentAt, Date.now(), lang)} ${formatTime(
                        message.sentAt,
                        lang,
                        clock
                      )}`}
                    </Typography>
                  </Stack>
                </Stack>
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </Stack>
    </DetailPage>
  )
}
