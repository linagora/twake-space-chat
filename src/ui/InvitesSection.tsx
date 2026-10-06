import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { InviteList, InviteRow } from '@/ds/InviteRow/InviteRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** The invitations the user has not answered, above the room list. */
export function InvitesSection(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: invites = [] } = useQuery({
    queryKey: ['invites', accountKey],
    queryFn: () => app.fetchInvites()
  })
  if (invites.length === 0) return null

  return (
    <>
      <SectionTitle>{t('invites.title')}</SectionTitle>
      <InviteList data-testid="invites">
        {invites.map(invite => (
          <InviteRow
            key={invite.roomId}
            data-testid="invite"
            name={invite.name}
            from={
              invite.inviterName
                ? t('invites.from', { name: invite.inviterName })
                : null
            }
            acceptLabel={t('invites.accept')}
            declineLabel={t('invites.decline')}
            onAccept={() => {
              void app
                .answerInvite(invite.roomId, true, 'pointer')
                .then(result => {
                  if (result.ok) {
                    void navigate(`/rooms/${encodeURIComponent(invite.roomId)}`)
                  }
                  return result
                })
            }}
            onDecline={() => {
              void app.answerInvite(invite.roomId, false, 'pointer')
            }}
          />
        ))}
      </InviteList>
    </>
  )
}
