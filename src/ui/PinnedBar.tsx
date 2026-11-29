import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

import { Icon, List as ListIcon } from '@linagora/twake-icons'
import {
  ListItemIcon,
  ListItemText,
  ListSubheader,
  MenuItem
} from '@linagora/twake-mui'

import { type PinnedMessage } from '@/domain/message'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import {
  firstPreviewLine,
  toPlainText
} from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { PinnedBanner } from '@/ds/PinnedBanner/PinnedBanner'
import { capitalisedName } from '@/ds/capitalisedName'

import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { pinnedLink, pinsOfThread } from './pinnedLink'
import { pinsQuery } from './queries'
import { type Translate, useI18n } from './useI18n'

/** What a pin shows on one line: its file name, or its first line. */
function preview(message: PinnedMessage): ReactNode {
  return (
    message.attachment?.name ?? (
      <InlineMarkdown text={firstPreviewLine(message.text)} />
    )
  )
}

/** `preview` in plain words, for the name of the banner. */
function spokenPreview(message: PinnedMessage): string {
  return message.attachment?.name ?? toPlainText(firstPreviewLine(message.text))
}

/** « 1/5 » and its words, « 1 of 5 », when several are pinned. */
function pinCounter(
  t: Translate,
  index: number,
  count: number
): { text: string; spoken: string } | undefined {
  if (count < 2) return undefined
  return {
    text: t('chat.pinnedOf', { index: index + 1, count }),
    spoken: t('chat.pinnedOfSpoken', { index: index + 1, count })
  }
}

/**
 * The pinned messages of a room under its header (banner « A3 », Clément,
 * 2026-11-28). With `onShowAll` (a room, its side pane): a click on the
 * banner, or on the list icon on its right, opens the pane of them all,
 * whatever their number (2026-11-29, reverses the quick menu of D851 in a
 * room). Without it (a thread, no side pane): one pin, a click goes to it;
 * several, the click opens the quick menu « M1 », numbered, the shown one
 * selected, and a row goes to its message, which the banner then shows.
 * The shown pin is local state, by id, so that a new pin does not move it;
 * it follows a pin opened elsewhere (`?event=`, « Go to message » of a card).
 * With a `threadId`, only the pins of that thread (D438).
 * Used by: ChatPaneTop, ThreadPanel.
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
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  const [isMenuOpen, setMenuOpen] = useState(false)
  const all = pins?.messages ?? []
  const pinned = threadId ? pinsOfThread(all, threadId) : all
  const [shownId, setShownId] = useShownPinId(pinned)
  // The last pinned first, until the user picks another
  const index = Math.max(
    0,
    pinned.findIndex(message => message.id === shownId)
  )
  const shown = pinned[index]
  if (!shown) return null
  // The quick menu serves a thread alone, where no pane lists them all
  const hasMenu = !onShowAll && pinned.length > 1
  const show = (message: PinnedMessage): void => {
    setShownId(message.id)
    setSearchParams(pinnedLink(message))
    app.tracking.trackUiAction({
      name: 'pinned_message_opened',
      roomId,
      input: 'pointer'
    })
  }
  const openMenu = (): void => {
    setMenuOpen(true)
  }
  const closeMenu = (): void => {
    setMenuOpen(false)
  }

  const count = pinned.length
  const label = t('chat.pinnedCount', { count })

  return (
    <PinnedBanner
      data-testid="pinned-banner"
      title={t('chat.pinned')}
      count={count}
      index={index}
      text={preview(shown)}
      spokenText={spokenPreview(shown)}
      onClick={
        onShowAll ??
        (hasMenu
          ? openMenu
          : () => {
              show(shown)
            })
      }
      action={
        onShowAll ? (
          <IconAction
            label={t('chat.pinnedAll')}
            data-testid="pinned-list"
            onClick={onShowAll}
          >
            <Icon icon={ListIcon} />
          </IconAction>
        ) : undefined
      }
      counter={pinCounter(t, index, count)}
      menu={
        hasMenu
          ? {
              isOpen: isMenuOpen,
              onClose: closeMenu,
              label,
              content: menuContent({
                pinned,
                shownId: shown.id,
                title: label,
                lang,
                onClose: closeMenu,
                onPick: show
              })
            }
          : undefined
      }
    />
  )
}

/**
 * The id of the pin the banner shows, and its setter (a row of the menu).
 *
 * How it works: local state, by id, so that a new pin does not move it;
 * when the message of the address (`?event=`) becomes a pin, opened from a
 * card of the pane or a link, the state follows it, adjusted during render
 * as React advises for state that follows a changing input. Kept after the
 * address forgets the message. Used by: PinnedBar.
 */
function useShownPinId(
  pinned: readonly PinnedMessage[]
): [string | undefined, (id: string) => void] {
  const [searchParams] = useSearchParams()
  const linked = searchParams.get('event')
  const linkedPin = pinned.find(message => message.id === linked)?.id
  const [shownId, setShownId] = useState<string>()
  const [seenPin, setSeenPin] = useState<string>()
  if (linkedPin !== seenPin) {
    setSeenPin(linkedPin)
    if (linkedPin) setShownId(linkedPin)
  }
  return [shownId, setShownId]
}

/**
 * The quick menu of the pins of a thread (« M1 »): « Pinned · N », a
 * numbered row per pin (its first line, author · age, the shown one
 * selected).
 * An array, not a component: the MenuList of MUI reads its direct
 * children to focus the selected row.
 */
function menuContent({
  pinned,
  shownId,
  title,
  lang,
  onClose,
  onPick
}: {
  pinned: readonly PinnedMessage[]
  shownId: string
  title: string
  lang: string
  onClose: () => void
  onPick: (message: PinnedMessage) => void
}): ReactNode[] {
  const now = Date.now()
  return [
    // Not sticky: the banner draws it with no band of its own
    <ListSubheader
      key="title"
      component="div"
      role="presentation"
      disableSticky
    >
      {title}
    </ListSubheader>,
    ...pinned.map((message, rank) => (
      <MenuItem
        key={message.id}
        data-testid="pinned-list-item"
        selected={message.id === shownId}
        onClick={() => {
          onClose()
          onPick(message)
        }}
      >
        <ListItemIcon>{rank + 1}</ListItemIcon>
        <ListItemText
          primary={preview(message)}
          secondary={`${message.senderName} · ${formatAge(message.sentAt, now, lang)}`}
          slotProps={{
            primary: { noWrap: true },
            // The line starts with the name: its capital, as on the cards
            secondary: {
              noWrap: true,
              className: capitalisedName(message.senderName)
            }
          }}
        />
      </MenuItem>
    ))
  ]
}
