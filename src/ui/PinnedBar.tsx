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
import {
  PinnedBanner,
  PinnedBannerPlaceholder,
  windowStart
} from '@/ds/PinnedBanner/PinnedBanner'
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

/** While the pins of a room that has some are fetched: the place of the bar. */
function placeholderWhile(
  hasPins: boolean | undefined,
  isPending: boolean
): ReactElement | null {
  return hasPins && isPending ? <PinnedBannerPlaceholder /> : null
}

/** The pins of a thread, or all of a room's when there is no thread. */
function pinsIn(
  all: readonly PinnedMessage[],
  threadId?: string
): readonly PinnedMessage[] {
  return threadId ? pinsOfThread(all, threadId) : all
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
 * The shown pin and what its last wheel step animates: `slideTo` is the
 * window start the stepper slid to.
 */
interface Shown {
  id: string
  way?: 1 | -1
  slideTo?: number
}

/**
 * The state after a wheel step from `index`, or nothing at the ends. The
 * strip of the stepper slides only when the step moves its window.
 */
function stepFrom(
  pinned: readonly PinnedMessage[],
  index: number,
  delta: 1 | -1
): Shown | undefined {
  const next = pinned[index + delta]
  if (!next) return undefined
  const start = windowStart(index + delta)
  return {
    id: next.id,
    way: delta,
    slideTo: start === windowStart(index) ? undefined : start
  }
}

/** The way the stepper slides: only while its window is where the step put it. */
function slideOf(shown: Shown | undefined, index: number): 1 | -1 | undefined {
  return shown?.slideTo === windowStart(index) ? shown.way : undefined
}

/**
 * The pin the banner shows, by id, and how to change it: `select` (a row of
 * the menu, a click) and `step` (the wheel, which also gives the `way` the
 * text arrives from, so that only a step animates).
 *
 * How it works: one local state `{ id, way?, slideTo? }`, by id, so that a
 * new pin does not move it and the way counts only while the pin it belongs
 * to is the one shown. `slideTo` is the window start of the stepper the step
 * slid to: the strip slides only while the window is still there, so a pin
 * added later that moves it does not slide it again. When the
 * message of the address (`?event=`) becomes a pin, opened from a card of the
 * pane or a link, the state follows it, without a way, adjusted during render
 * as React advises for state that follows a changing input. Kept after the
 * address forgets the message. The last pinned is shown until the user picks
 * another. Used by: PinnedBar.
 */
function useShownPin(pinned: readonly PinnedMessage[]): {
  index: number
  way?: 1 | -1
  slide?: 1 | -1
  select: (id: string) => void
  step: (delta: 1 | -1) => void
} {
  const [searchParams] = useSearchParams()
  const linked = searchParams.get('event')
  const linkedPin = pinned.find(message => message.id === linked)?.id
  const [shown, setShown] = useState<Shown>()
  const [seenPin, setSeenPin] = useState<string>()
  if (linkedPin !== seenPin) {
    setSeenPin(linkedPin)
    if (linkedPin) setShown({ id: linkedPin })
  }
  const found = pinned.findIndex(message => message.id === shown?.id)
  const index = Math.max(0, found)
  // A pin that went away leaves no way behind: the fallback just shows
  const current = found < 0 ? undefined : shown
  return {
    index,
    way: current?.way,
    slide: slideOf(current, index),
    select: id => {
      setShown({ id })
    },
    step: delta => {
      const next = stepFrom(pinned, index, delta)
      if (next) setShown(next)
    }
  }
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
