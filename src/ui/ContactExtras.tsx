import { useQueries, useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Check, Icon, Share } from '@linagora/twake-icons'

import { userPermalink } from '@/domain/permalink'
import { chatsInCommon } from '@/domain/room'
import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { ChatRows } from './ChatRows'
import { useChatApp } from './chatAppContext'
import { membersQuery, roomListQuery } from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'

/**
 * « Share contact »: the matrix.to link of the person to the sharing of the
 * system (Web Share API), or copied where the browser has none (Firefox
 * desktop).
 */
export function ShareContactAction({
  userId,
  name
}: {
  userId: string
  name: string
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { isCopied, copy } = useCopy()
  const canShare = typeof navigator.share === 'function'
  return (
    <PanelAction
      data-testid="share-contact"
      icon={<Icon icon={isCopied ? Check : Share} />}
      label={isCopied ? t('info.copied') : t('profile.shareContact')}
      onClick={() => {
        const url = userPermalink(userId)
        if (!canShare) {
          void copy(url).then(done => {
            if (done) {
              app.tracking.trackUiAction({
                name: 'contact_shared',
                method: 'copy',
                input: 'pointer'
              })
            }
            return done
          })
          return
        }
        // A closed sheet rejects: nothing to report
        void navigator
          .share({ title: name, url })
          .then(() => {
            app.tracking.trackUiAction({
              name: 'contact_shared',
              method: 'share',
              input: 'pointer'
            })
            return undefined
          })
          .catch(() => undefined)
      }}
    />
  )
}

/** The chats the user has in common with a person (`chatsInCommon`). */
export function SharedChats({
  userId
}: {
  userId: string
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const candidates = rooms.filter(entry => entry.room.kind !== 'direct')
  const shared = useQueries({
    queries: candidates.map(entry =>
      membersQuery(app, accountKey, entry.room.id)
    ),
    combine: results => {
      const members = new Map(
        candidates.map((entry, index) => [entry.room.id, results[index]?.data])
      )
      return chatsInCommon(candidates, roomId => members.get(roomId), userId)
    }
  })
  if (shared.length === 0) return null
  return (
    <ChatRows
      title={t('profile.sharedChats')}
      testId="shared-chats"
      rowTestId="shared-chat"
      rows={shared.map(entry => ({
        id: entry.room.id,
        name: entry.room.name,
        avatarUrl: entry.room.avatarUrl ?? null
      }))}
      onOpen={id => {
        void navigate(`/rooms/${encodeURIComponent(id)}`)
      }}
    />
  )
}
