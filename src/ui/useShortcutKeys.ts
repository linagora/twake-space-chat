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

type ShortcutHandlers = Partial<
  Record<Exclude<ShortcutAction, 'openSpotchat'>, () => boolean>
>

const POPUP =
  '.MuiModal-root:not(.MuiModal-hidden), [role="dialog"][aria-modal="true"]'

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

const roomRows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(
    '[data-testid="room-list"] [data-select-id]'
  )
]

function roomOfPath(pathname: string): string | null {
  const found = /^\/rooms\/([^/]+)/.exec(pathname)
  return found?.[1] ? safeDecode(found[1]) : null
}

const focusedThreadId = (): string | undefined =>
  document.activeElement?.closest<HTMLElement>('[data-thread-id]')?.dataset
    .threadId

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
    void navigate(`/rooms/${encodeURIComponent(next)}`, {
      state: { compose: true }
    })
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
      const newest = view?.messages.findLast(message => message.thread)?.thread
      if (!newest) return false
      openThread(newest.threadId, 'keyboard')
      return true
    }
  })
}
