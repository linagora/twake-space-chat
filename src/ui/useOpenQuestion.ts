import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { findOpenQuestion, type OpenQuestion } from '@/domain/assistantQuestion'
import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { channelThreadsQuery } from './queries'
import { useMyBot } from './useMyBot'

export function useOpenQuestion(
  roomId: string,
  messages: readonly Message[]
): OpenQuestion | null {
  const { app, accountKey, assistantCreatorId = null } = useChatApp()
  const assistantId = useMyBot()?.userId ?? null
  const { data: threads } = useQuery(
    channelThreadsQuery(app, accountKey, roomId)
  )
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
