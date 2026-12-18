import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { mergeLines, newestShownAt, type RoomLine } from '@/domain/roomLine'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

export function useIdentityLines(
  roomId: string,
  myBotId: string | null,
  shown: {
    messages: readonly { sentAt: number }[]
    lines?: readonly RoomLine[]
  }
): RoomLine[] {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.identityWarnings(accountKey, roomId)
  const { data: warnings = [] } = useQuery({
    queryKey,
    queryFn: () => app.encryption.fetchIdentityWarnings(roomId)
  })
  const [placed, setPlaced] = useState<
    { userId: string; name: string; at: number }[]
  >([])

  useEffect(() => {
    const fresh = warnings.filter(
      person =>
        person.userId !== myBotId &&
        !placed.some(line => line.userId === person.userId)
    )
    if (fresh.length === 0) return
    const at = (newestShownAt(shown.messages, shown.lines) ?? Date.now()) + 1
    setPlaced(lines => [...lines, ...fresh.map(person => ({ ...person, at }))])
    void Promise.all(
      fresh.map(person =>
        app.encryption.approveIdentity(person.userId, 'pointer')
      )
    ).then(() => queryClient.invalidateQueries({ queryKey }))
  }, [warnings, myBotId])

  return mergeLines(
    shown.lines,
    placed.map(({ userId, name, at }) => ({
      id: `identity-${userId}`,
      at,
      kind: 'identity',
      name
    }))
  )
}
