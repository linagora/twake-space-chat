import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * A line in the conversation when the identity of a member changed. The
 * identity is pinned again as the line shows (never marked verified), so
 * sending is never blocked; the line stays after the pin. The assistant of
 * the user is left to `watchMyAssistantKeys`, which trusts only what ToM
 * attests.
 */
export function IdentityLines({
  roomId,
  myBotId
}: {
  roomId: string
  myBotId: string | null
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.identityWarnings(accountKey, roomId)
  const { data: warnings = [] } = useQuery({
    queryKey,
    queryFn: () => app.encryption.fetchIdentityWarnings(roomId)
  })
  // Kept here: once pinned, the query no longer returns the person
  const [shown, setShown] = useState<{ userId: string; name: string }[]>([])

  useEffect(() => {
    const fresh = warnings.filter(
      person =>
        person.userId !== myBotId &&
        !shown.some(line => line.userId === person.userId)
    )
    if (fresh.length === 0) return
    setShown(lines => [...lines, ...fresh])
    void Promise.all(
      fresh.map(person =>
        // ponytail: not a user input, 'pointer' as the other effects do
        app.encryption.approveIdentity(person.userId, 'pointer')
      )
    ).then(() => queryClient.invalidateQueries({ queryKey }))
  }, [warnings, myBotId])

  return (
    <>
      {shown.map(person => (
        <Typography
          key={person.userId}
          variant="caption"
          color="text.secondary"
          role="status"
          data-testid="identity-line"
          align="center"
          component="p"
        >
          {t('profile.identityLine', { name: person.name })}
        </Typography>
      ))}
    </>
  )
}
