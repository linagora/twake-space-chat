import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { type InputMethod } from '@/application/analytics/events'
import { safeDecode } from '@/domain/safeDecode'
import { matchesShortcut, type ShortcutAction } from '@/domain/shortcuts'
import { IS_MAC } from '@/ds/platform'

import { useChatApp } from './chatAppContext'
import { chatViewQuery } from './queries'
import { useShortcuts } from './shortcutPreferences'

// The keys of Settings › Shortcuts that act on the rooms screen (Clément,
// 2026-11-20). Spotchat listens to its own key (QuickSwitcher).

/** What a key does; true when it did something, false when nothing was to do. */
type ShortcutHandlers = Partial<
  Record<Exclude<ShortcutAction, 'openSpotchat'>, () => boolean>
>

/**
 * A layer of the app over the screen, the keys wait under it: a MUI Modal
 * (Dialog, Menu, Popover: the « … » of a message, the emoji picker; a closed
 * `keepMounted` one is `MuiModal-hidden`) or a modal dialog (the side pane
 * over the room on a phone). A thread window is a dialog too, but
 * `aria-modal="false"` and no Modal: part of the page, as the toasts
 * (Snackbar, no Modal).
 */
const POPUP =
  '.MuiModal-root:not(.MuiModal-hidden), [role="dialog"][aria-modal="true"]'

/**
 * Runs the handler of the action whose key (as the user set it) was pressed.
 *
 * How it works: one `keydown` listener on the page, added by an Effect;
 * `useEffectEvent` lets it read the latest handlers and keys without being
 * added again. It leaves a key another handler already took
 * (`defaultPrevented`, e.g. the recorder of the Settings) and every key under
 * a popup layer (`POPUP`), looked up only once the key is one of an action:
 * the other keys, typing above all, cost no query of the page. A key of an
 * action is always taken (`preventDefault`), even when there is nothing to
 * do, so that it never moves the caret at the end of the list; it is counted
 * (`shortcut_used`) only when it acted.
 */
function useShortcutKeys(handlers: ShortcutHandlers): void {
  const { app } = useChatApp()
  const bindings = useShortcuts()
  const onKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (event.defaultPrevented) return
    const actions = Object.keys(handlers) as (keyof ShortcutHandlers)[]
    const action = actions.find(one =>
      matchesShortcut(bindings[one], event, IS_MAC)
    )
    if (action === undefined || document.querySelector(POPUP)) return
    event.preventDefault()
    if (handlers[action]?.() !== true) return
    app.tracking.trackUiAction({
      name: 'shortcut_used',
      action,
      input: 'keyboard'
    })
  })
  useEffect(() => {
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}

/**
 * The room `step` rows away from `current` among `rows`, in their order on
 * screen; a room shown twice (a favourite in its space) counts once, where
 * it shows first. Without a current room among them: the first row going
 * down, the last going up. Null past either end.
 */
function roomNextTo(
  rows: readonly string[],
  current: string | null,
  step: 1 | -1
): string | null {
  const rooms = [...new Set(rows)]
  const index = current === null ? -1 : rooms.indexOf(current)
  if (index < 0) return (step > 0 ? rooms[0] : rooms.at(-1)) ?? null
  return rooms[index + step] ?? null
}

/** The rows of the room list on screen, in order: a folded section has none. */
const roomRows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(
    '[data-testid="room-list"] [data-select-id]'
  )
]

/** The room an address shows, if any. */
function roomOfPath(pathname: string): string | null {
  const found = /^\/rooms\/([^/]+)/.exec(pathname)
  // A broken escape names no room (#1446)
  return found?.[1] ? safeDecode(found[1]) : null
}

/** The thread holding the keyboard (ThreadPanel: a window, or the thread
 *  expanded into the middle column), if any. */
const focusedThreadId = (): string | undefined =>
  document.activeElement?.closest<HTMLElement>('[data-thread-id]')?.dataset
    .threadId

/**
 * The keys of the rooms screen: the previous and the next room of the room
 * list (opened by their address, never by a click: a voice row would join
 * its call; its row scrolled into the list, so that it stays in sight; the
 * caret in its message field, as a room picked in Spotchat, D509) and the
 * closing of a thread window, through `onCloseThread`, the code of its close
 * button (which puts the keyboard back on its root when it was in the window
 * or on the page, and leaves it anywhere else): the thread holding the
 * keyboard (a window or the expanded one, by `data-thread-id`), else the
 * window opened last.
 *
 * Used by: RoomsScreen.
 * @param threads - The thread windows, the one opened last first.
 */
export function useRoomsScreenKeys<T extends { threadId: string }>(
  threads: readonly T[],
  onCloseThread: (thread: T) => void
): void {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const openRoomNextTo = (step: 1 | -1): boolean => {
    const rows = roomRows()
    const ids = rows.map(row => row.dataset.selectId ?? '')
    const next = roomNextTo(ids, roomOfPath(pathname), step)
    if (next === null) return false
    // `compose`: the caret goes to the message field of the room, as from
    // Spotchat, instead of its title (D509, ChatPaneFooter)
    void navigate(`/rooms/${encodeURIComponent(next)}`, {
      state: { compose: true }
    })
    // The row is already on screen (it was read there), where it shows
    // first; jsdom has no scrollIntoView
    const row: Partial<Element> | undefined = rows[ids.indexOf(next)]
    row?.scrollIntoView?.({ block: 'nearest' })
    return true
  }
  useShortcutKeys({
    previousRoom: () => openRoomNextTo(-1),
    nextRoom: () => openRoomNextTo(1),
    closeThread: () => {
      const focused = focusedThreadId()
      const thread = threads.find(one => one.threadId === focused) ?? threads[0]
      if (thread === undefined) return false
      onCloseThread(thread)
      return true
    }
  })
}

/**
 * The key that opens the newest thread of the room on screen: the last
 * message with replies in the view of the room already loaded, read from
 * the query cache at the press (no subscription: the screen does not render
 * again on every message). Opens it through `openThread`, the path of the
 * thread button.
 *
 * Used by: RoomScreen (useRoomThreads).
 */
export function useOpenThreadKey(
  roomId: string,
  openThread: (threadId: string, input: InputMethod) => void
): void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useShortcutKeys({
    openThread: () => {
      const view = queryClient.getQueryData(
        chatViewQuery(app, accountKey, roomId).queryKey
      )
      // ponytail: the latest messages only; a view jumped far back (?event=)
      // is another query and is not read
      const newest = view?.messages.findLast(message => message.thread)?.thread
      if (!newest) return false
      openThread(newest.threadId, 'keyboard')
      return true
    }
  })
}
