import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Collapse, List } from '@linagora/twake-mui'

import { InviteRow } from '@/ds/InviteRow/InviteRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { UNFOLD } from '@/ds/motion'

import { useChatApp } from './chatAppContext'
import { invitesQuery, refreshAccount } from './queries'
import { useI18n } from './useI18n'

export function InvitesSection(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: invites = [], isSuccess } = useQuery(
    invitesQuery(app, accountKey)
  )
  const [first, setFirst] = useState<ReadonlySet<string> | null>(null)
  if (isSuccess && first === null) {
    setFirst(new Set(invites.map(invite => invite.roomId)))
  }
  const answer = useMutation({
    mutationFn: async ({
      roomId,
      accept
    }: {
      roomId: string
      accept: boolean
    }) => {
      const result = await app.rooms.answerInvite(roomId, accept, 'pointer')
      if (!result.ok) throw new Error(result.error)
    },
    onSuccess: (_, { roomId, accept }) => {
      void refreshAccount(queryClient, accountKey)
      if (accept) void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  if (invites.length === 0) return null

  return (
    <>
      <SectionTitle>{t('invites.title')}</SectionTitle>
      {answer.isError && answer.variables.accept ? (
        <Alert severity="error" role="alert" data-testid="invite-join-error">
          {t('switcher.joinFailed')}
        </Alert>
      ) : null}
      <List disablePadding data-testid="invites">
        {invites.map(invite => (
          <Unfolding key={invite.roomId} isLate={!first?.has(invite.roomId)}>
            <InviteRow
              data-testid="invite"
              name={invite.name}
              from={
                invite.inviterId
                  ? t('invites.from', { name: invite.inviterId })
                  : null
              }
              acceptLabel={t('invites.accept')}
              declineLabel={t('invites.decline')}
              onAccept={() => {
                answer.mutate({ roomId: invite.roomId, accept: true })
              }}
              onDecline={() => {
                answer.mutate({ roomId: invite.roomId, accept: false })
              }}
            />
          </Unfolding>
        ))}
      </List>
    </>
  )
}

function Unfolding({
  isLate,
  children
}: {
  isLate: boolean
  children: ReactElement
}): ReactElement {
  return isLate ? (
    <Collapse in appear role="none" {...UNFOLD}>
      {children}
    </Collapse>
  ) : (
    children
  )
}
