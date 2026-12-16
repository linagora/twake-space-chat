import { useEffect, useSyncExternalStore } from 'react'

import { useChatApp } from './chatAppContext'

// The rooms taken over, per account (keyed by its `app`): a store of its own
// rather than a state of the pane, since the pane, its menus and the thread
// window all ask. A WeakMap keeps it from outliving the account.
const taken = new WeakMap<object, Set<string>>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Whether the room is read only for the user (D944): a supervised bot account
 * writes nothing there until its owner takes the room over. Always false for
 * a person.
 *
 * How it works: subscribes with useSyncExternalStore to the set of rooms
 * taken over, so the pane and the thread window agree at once.
 *
 * Used by: ChatPaneFooter, useMessageActions, ThreadConversation.
 */
export function useIsReadOnly(roomId: string): boolean {
  const { app, isSupervised } = useChatApp()
  const isTaken = useSyncExternalStore(
    subscribe,
    () => taken.get(app)?.has(roomId) ?? false
  )
  return !!isSupervised && !isTaken
}

function setTaken(app: object, roomId: string, isTaken: boolean): void {
  const rooms = taken.get(app) ?? new Set<string>()
  if (isTaken) rooms.add(roomId)
  else rooms.delete(roomId)
  taken.set(app, rooms)
  listeners.forEach(listener => {
    listener()
  })
}

/** Takes the room over: every screen of it writes as the bot from now on. */
export function useTakeOver(roomId: string): () => void {
  const { app } = useChatApp()
  return () => {
    setTaken(app, roomId, true)
  }
}

/**
 * Forgets the take-over when the pane of the room closes: opening the room
 * again reads only again. Called by the pane (its footer) alone, so a thread
 * window beside it cannot keep the room open on its own.
 *
 * Used by: ChatPaneFooter.
 */
export function useForgetTakeOver(roomId: string): void {
  const { app } = useChatApp()
  useEffect(
    () => () => {
      setTaken(app, roomId, false)
    },
    [app, roomId]
  )
}
