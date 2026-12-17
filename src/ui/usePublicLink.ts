import { useQuery } from '@tanstack/react-query'

import { publicPagePath } from '@/domain/roomManagement'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useCopy } from './useCopy'

export function usePublicLink(roomId: string): {
  link: string | null
  isCopied: boolean
  copy: () => void
} {
  const { app, accountKey, publicPagesUrl = null } = useChatApp()
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  const room = (entries ?? []).find(entry => entry.room.id === roomId)?.room
  const path = room ? publicPagePath(room) : null
  const link = path && publicPagesUrl ? publicPagesUrl + path : null
  const { isCopied, copy } = useCopy()
  return {
    link,
    isCopied,
    copy: () => {
      if (!link) return
      void copy(link).then(copied => {
        if (copied) {
          app.tracking.trackUiAction({
            name: 'page_link_copied',
            roomId,
            input: 'pointer'
          })
        }
        return undefined
      })
    }
  }
}
