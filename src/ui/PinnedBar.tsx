import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, List as ListIcon, Pin } from '@linagora/twake-icons'
import { ListItemIcon, ListItemText, Menu, MenuItem } from '@linagora/twake-mui'

import { type PinnedMessage } from '@/domain/message'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { firstPreviewLine } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { PinnedBanner } from '@/ds/PinnedBanner/PinnedBanner'

import { useChatApp } from './chatAppContext'
import { pinnedLink, pinsOfThread } from './pinnedLink'
import { pinsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The pinned messages of a room under its header: one shown; a click goes
 * to it, or, when several are pinned and `onShowAll` is given, opens them
 * all in the side pane (D506); without it, each click shows the next (as the
 * Flutter Twake Chat). The list icon lists them all. With a `threadId`,
 * only the pins of that thread (D438).
 */
export function PinnedBar({
  roomId,
  threadId,
  onShowAll
}: {
  roomId: string
  threadId?: string
  onShowAll?: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  // Each click shows the next pinned message, from the last pinned
  const [pinIndex, setPinIndex] = useState(0)
  const [listAnchor, setListAnchor] = useState<HTMLElement | null>(null)
  const pinned = threadId
    ? pinsOfThread(pins?.messages ?? [], threadId)
    : (pins?.messages ?? [])
  const index = pinIndex % Math.max(pinned.length, 1)
  const shown = pinned[index]
  if (!shown) return null
  const show = (message: PinnedMessage): void => {
    setSearchParams(pinnedLink(message))
    app.tracking.trackUiAction({
      name: 'pinned_message_opened',
      roomId,
      input: 'pointer'
    })
  }

  return (
    <>
      <PinnedBanner
        data-testid="pinned-banner"
        title={
          pinned.length === 1
            ? t('chat.pinned')
            : t('chat.pinnedOf', { index: index + 1, count: pinned.length })
        }
        text={
          shown.attachment?.name ?? (
            <InlineMarkdown text={firstPreviewLine(shown.text)} />
          )
        }
        onClick={() => {
          if (pinned.length > 1 && onShowAll) {
            onShowAll()
            return
          }
          show(shown)
          setPinIndex(next => next + 1)
        }}
        action={
          <IconAction
            label={t('chat.pinnedAll')}
            data-testid="pinned-list"
            aria-haspopup="menu"
            onClick={event => {
              setListAnchor(event.currentTarget)
            }}
          >
            <Icon icon={ListIcon} />
          </IconAction>
        }
      />
      <Menu
        anchorEl={listAnchor}
        open={listAnchor !== null}
        onClose={() => {
          setListAnchor(null)
        }}
      >
        {pinned.map(message => (
          <MenuItem
            key={message.id}
            data-testid="pinned-list-item"
            onClick={() => {
              setListAnchor(null)
              show(message)
            }}
          >
            <ListItemIcon>
              <Icon icon={Pin} />
            </ListItemIcon>
            <ListItemText
              primary={
                message.attachment?.name ?? (
                  <InlineMarkdown text={firstPreviewLine(message.text)} />
                )
              }
              secondary={message.senderName}
              slotProps={{ primary: { noWrap: true } }}
            />
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
