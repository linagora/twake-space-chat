import { useEffect, useMemo, useState } from 'react'

import { findOpenQuestion, type OpenQuestion } from '@/domain/assistantQuestion'
import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { useMyBot } from './useMyBot'

/**
 * The open question of a room, among its messages: the newest yes/no
 * question of the assistant of the user (ToM) or of the creator (the
 * environment). Looked at again when it closes, so its buttons go then.
 */
export function useOpenQuestion(
  messages: readonly Message[]
): OpenQuestion | null {
  const { assistantCreatorId = null } = useChatApp()
  const assistantId = useMyBot()?.userId ?? null
  // When the last open question closed: never looked at as earlier
  const [closedAt, setClosedAt] = useState(0)
  const question = useMemo(
    () =>
      findOpenQuestion(
        messages,
        [assistantId, assistantCreatorId].filter(id => id !== null),
        Math.max(Date.now(), closedAt)
      ),
    [messages, assistantId, assistantCreatorId, closedAt]
  )
  const closesAt = question?.closesAt ?? null
  useEffect(() => {
    if (closesAt === null) return
    const timer = setTimeout(() => {
      setClosedAt(closesAt)
    }, closesAt - Date.now())
    return () => {
      clearTimeout(timer)
    }
  }, [closesAt])
  return question
}
