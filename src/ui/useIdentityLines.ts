import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { mergeLines, newestShownAt, type RoomLine } from '@/domain/roomLine'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/**
 * The conversation's lines with « X has new security keys » (D292) among
 * them. A member whose identity changed is pinned again as the line shows
 * (never marked verified), so sending is never blocked; the line stays after
 * the pin, as the query no longer returns the person. The assistant of the
 * user is left to `watchMyAssistantKeys`, which trusts only what ToM attests.
 *
 * Each line takes its place once, when it first shows: just after the newest
 * of `shown`, by server time (the clock of the device only when nothing is
 * shown), so a skewed clock cannot misplace it. The place never moves.
 * Used by: ChatPane (for `MessageRun`).
 *
 * @returns `shown.lines` and the identity lines, in order of time
 */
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
  // Kept here: once pinned, the query no longer returns the person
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
    // Placed here, once: it never moves afterwards
    const at = (newestShownAt(shown.messages, shown.lines) ?? Date.now()) + 1
    setPlaced(lines => [...lines, ...fresh.map(person => ({ ...person, at }))])
    void Promise.all(
      fresh.map(person =>
        // ponytail: not a user input, 'pointer' as the other effects do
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
