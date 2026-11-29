import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, Previous } from '@linagora/twake-icons'

import { type Message } from '@/domain/message'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PinnedCard } from '@/ds/PinnedCard/PinnedCard'
import { RichText } from '@/ds/RichText/RichText'
import { Stack } from '@/ds/Stack/Stack'
import { capitalisedName } from '@/ds/capitalisedName'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { pinnedLink } from './pinnedLink'
import { pinsQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/**
 * Every pinned message of a room in the side pane, one card each, numbered
 * in the order of the banner, under « Pinned · N »: what the pinned bar
 * opens (D781, D647, option A of 2026-11-28). « Go to message », or a
 * click anywhere on its card, shows it in the conversation; « Unpin », for
 * who may change the pins, takes it out. The rows come from `pinsQuery` (TanStack
 * Query), read again after an unpin. Used by: InfoPanel.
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
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [, setSearchParams] = useSearchParams()
  const pins = pinsQuery(app, accountKey, roomId)
  const { data } = useQuery(pins)
  const messages = data?.messages ?? []

  const open = (message: Message): void => {
    setSearchParams(pinnedLink(message))
    app.tracking.trackUiAction({
      name: 'pinned_message_opened',
      roomId,
      input: 'pointer'
    })
    onShown()
  }
  const unpin = async (message: Message): Promise<void> => {
    const result = await app.messages.setPinned(
      roomId,
      [message.id],
      false,
      'pointer'
    )
    if (!result.ok) {
      // As notifyMessageFailed, without the import of every message dialog
      showToast({
        message: t('chat.actionFailed', {
          reason: describeError(t, result.error)
        }),
        isError: true,
        testId: 'message-notice'
      })
    }
    await queryClient.invalidateQueries({ queryKey: pins.queryKey })
  }

  return (
    <DetailPage
      data-testid="info-panel"
      isInScroller
      header={
        <PaneHeader
          level={1}
          focusKey={roomId}
          // The count once known; until then, no « 0 » that is not true
          title={
            data
              ? t('chat.pinnedCount', { count: messages.length })
              : t('chat.pinnedAll')
          }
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
      <Stack padding={2} data-testid="pinned-view">
        <Stack component="ul" gap={1.5}>
          {messages.map((message, index) => (
            <PinnedItem
              key={message.id}
              message={message}
              position={index + 1}
              onOpen={() => {
                open(message)
              }}
              onUnpin={
                data?.canChange
                  ? () => {
                      void unpin(message)
                    }
                  : undefined
              }
            />
          ))}
        </Stack>
      </Stack>
    </DetailPage>
  )
}

/**
 * One pin as its card: the data of the message put in the words of the
 * reader (date, time, labels), the body drawn as its bubble draws it
 * (RichText of the HTML, else of the text), a file by its name.
 * Used by: PinnedView.
 */
function PinnedItem({
  message,
  position,
  onOpen,
  onUnpin
}: {
  message: Message
  position: number
  onOpen: () => void
  onUnpin?: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  return (
    <PinnedCard
      avatar={
        <PersonAvatar
          name={message.senderName}
          mxcUrl={message.senderAvatarUrl}
          size={32}
        />
      }
      author={message.senderName}
      authorClassName={capitalisedName(message.senderName)}
      sentAt={`${formatDay(message.sentAt, Date.now(), lang)} ${formatTime(
        message.sentAt,
        lang,
        clock
      )}`}
      position={position}
      labels={{
        readAll: t('chat.pinnedReadAll'),
        showLess: t('chat.pinnedShowLess'),
        open: t('chat.goToMessage'),
        unpin: t('chat.unpin')
      }}
      onOpen={onOpen}
      onUnpin={onUnpin}
    >
      {message.attachment ? (
        message.attachment.name
      ) : (
        <RichText
          html={message.html}
          text={message.text}
          everyone={message.mentionsRoom === true}
        />
      )}
    </PinnedCard>
  )
}
