import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { findOpenQuestion, type OpenQuestion } from '@/domain/assistantQuestion'
import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useMyBot } from './useMyBot'

/**
 * The open question of a room, among its messages: the newest yes/no
 * question of the assistant of the user (ToM) or of the creator (the
 * environment). None until the threads of the room are read, since a reply
 * of the user there closes it too. Looked at again when it closes, so its
 * buttons go then.
 */
export function useOpenQuestion(
  roomId: string,
  messages: readonly Message[]
): OpenQuestion | null {
  const { app, accountKey, assistantCreatorId = null } = useChatApp()
  const assistantId = useMyBot()?.userId ?? null
  const { data: threads } = useQuery({
    queryKey: chatKeys.threads(accountKey, roomId),
    queryFn: () => app.threads.fetchChannelThreads(roomId)
  })
  // The lowest the clock may read: when the last open question closed, so a
  // timer that fires a little early still closes it
  const [clockFloor, setClockFloor] = useState(0)
  const question = useMemo(
    () =>
      threads
        ? findOpenQuestion(
            messages,
            threads,
            [assistantId, assistantCreatorId].filter(id => id !== null),
            Math.max(Date.now(), clockFloor)
          )
        : null,
    [messages, threads, assistantId, assistantCreatorId, clockFloor]
  )
  const closesAt = question?.closesAt ?? null
  useEffect(() => {
    if (closesAt === null) return
    const timer = setTimeout(() => {
      setClockFloor(closesAt)
    }, closesAt - Date.now())
    return () => {
      clearTimeout(timer)
    }
  }, [closesAt])
  return question
}
