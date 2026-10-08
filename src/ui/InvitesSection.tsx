import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Collapse } from '@linagora/twake-mui'

import { InviteList, InviteRow } from '@/ds/InviteRow/InviteRow'
import {
  SectionTitle,
  type SectionTitleProps
} from '@/ds/SectionTitle/SectionTitle'
import { EASE_OUT } from '@/ds/motion'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * The invitations the user has not answered, above the room list; they fold
 * as its other sections do (D37).
 */
export function InvitesSection({
  expander
}: {
  expander: NonNullable<SectionTitleProps['expander']>
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: invites = [] } = useQuery({
    queryKey: ['invites', accountKey],
    queryFn: () => app.rooms.fetchInvites()
  })
  if (invites.length === 0) return null

  return (
    <>
      <SectionTitle expander={expander}>{t('invites.title')}</SectionTitle>
      {/* A block of its own: in the scrolling column the Collapse
          (overflow hidden) would shrink and its rooms spill over the next title */}
      <div>
        <Collapse
          in={expander.isOpen}
          timeout={200}
          easing={EASE_OUT}
          unmountOnExit
        >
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
                  void app.rooms
                    .answerInvite(invite.roomId, true, 'pointer')
                    .then(result => {
                      if (result.ok) {
                        void navigate(
                          `/rooms/${encodeURIComponent(invite.roomId)}`
                        )
                      }
                      return result
                    })
                }}
                onDecline={() => {
                  void app.rooms.answerInvite(invite.roomId, false, 'pointer')
                }}
              />
            ))}
          </InviteList>
        </Collapse>
      </div>
    </>
  )
}
