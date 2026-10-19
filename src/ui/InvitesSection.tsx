import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Collapse } from '@linagora/twake-mui'

import { normalizeForSearch } from '@/domain/search'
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
  expander,
  needle,
  view
}: {
  expander: NonNullable<SectionTitleProps['expander']>
  /** The search of the list, normalised; empty when none. */
  needle: string
  /** The chip of the list: an invite is never a favourite nor unread. */
  view: 'all' | 'unread' | 'favourites' | 'spaces' | 'directs' | 'broadcasts'
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: all = [] } = useQuery({
    queryKey: ['invites', accountKey],
    queryFn: () => app.rooms.fetchInvites()
  })
  const invites = all.filter(
    invite =>
      normalizeForSearch(invite.name).includes(needle) &&
      (view === 'all' ||
        (view === 'directs' && invite.isDirect) ||
        (view === 'spaces' && invite.isSpace))
  )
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
