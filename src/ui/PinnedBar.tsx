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
import {
  PinnedBanner,
  PinnedBannerPlaceholder
} from '@/ds/PinnedBanner/PinnedBanner'
import { capitalisedName } from '@/ds/capitalisedName'

import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { pinnedLink } from './pinnedLink'
import { pinsQuery } from './queries'
import {
  pinCounter,
  pinsIn,
  preview,
  spokenPreview,
  useShownPin
} from './shownPin'
import { useI18n } from './useI18n'

/** While the pins of a room that has some are fetched: the place of the bar. */
function placeholderWhile(
  hasPins: boolean | undefined,
  isPending: boolean
): ReactElement | null {
  return hasPins && isPending ? <PinnedBannerPlaceholder /> : null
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
 * The wheel over the banner browses them (Clément, 2026-12-02), stopping at
 * the ends, and changes only the shown pin: no address, no event.
 * With a `threadId`, only the pins of that thread (D438).
 * Used by: ChatPaneTop, ThreadPanel.
 */
export function PinnedBar({
  roomId,
  threadId,
  hasPins,
  onShowAll
}: {
  roomId: string
  threadId?: string
  /**
   * The state of the room lists pins: until they are fetched the bar is an
   * inert placeholder of its height, so the conversation does not jump.
   * Not for a thread.
   */
  hasPins?: boolean
  onShowAll?: () => void
}): ReactElement | null {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data: pins, isPending } = useQuery(pinsQuery(app, accountKey, roomId))
  const [isMenuOpen, setMenuOpen] = useState(false)
  const pinned = pinsIn(pins?.messages ?? [], threadId)
  const { index, way, slide, select, step } = useShownPin(pinned)
  const shown = pinned[index]
  if (!shown) return placeholderWhile(hasPins, isPending)
  // The quick menu serves a thread alone, where no pane lists them all
  const hasMenu = !onShowAll && pinned.length > 1
  const show = (message: PinnedMessage): void => {
    select(message.id)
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
      lineKey={shown.id}
      arriveWay={way}
      slideWay={slide}
      onStep={step}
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
