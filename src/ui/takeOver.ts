import { useEffect, useSyncExternalStore } from 'react'

import { useChatApp } from './chatAppContext'

const taken = new WeakMap<object, Set<string>>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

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
  for (const listener of listeners) listener()
}

export function useTakeOver(roomId: string): () => void {
  const { app } = useChatApp()
  return () => {
    setTaken(app, roomId, true)
  }
}

export function useForgetTakeOver(roomId: string): void {
  const { app } = useChatApp()
  useEffect(
    () => () => {
      setTaken(app, roomId, false)
    },
    [app, roomId]
  )
}
