import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Collapse } from '@linagora/twake-mui'

import { type RoomInvite } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'
import { InviteList, InviteRow } from '@/ds/InviteRow/InviteRow'
import {
  SectionTitle,
  type SectionTitleProps
} from '@/ds/SectionTitle/SectionTitle'
import { EASE_OUT } from '@/ds/motion'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

type ListView =
  'all' | 'unread' | 'favourites' | 'spaces' | 'directs' | 'broadcasts'

/**
 * The invitations that match the search and the chip of the list: an invite
 * is never a favourite nor unread, and the kind of an invited room is not
 * known for a broadcast (a moderated channel is told by power levels an
 * invitation does not carry).
 */
export function useShownInvites(
  /** The search of the list, normalised; empty when none. */
  needle: string,
  view: ListView
): readonly RoomInvite[] {
  const { app, accountKey } = useChatApp()
  const { data: all = [] } = useQuery({
    queryKey: ['invites', accountKey],
    queryFn: () => app.rooms.fetchInvites()
  })
  return all.filter(
    invite =>
      normalizeForSearch(invite.name).includes(needle) &&
      (view === 'all' ||
        (view === 'directs' && invite.isDirect) ||
        (view === 'spaces' && invite.isSpace))
  )
}

/**
 * The invitations the user has not answered, above the room list; they fold
 * as its other sections do (D37).
 */
export function InvitesSection({
  expander,
  invites
}: {
  expander: NonNullable<SectionTitleProps['expander']>
  invites: readonly RoomInvite[]
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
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
