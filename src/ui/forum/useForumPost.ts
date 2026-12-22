import { useQuery } from '@tanstack/react-query'
import { type SetURLSearchParams } from 'react-router'

import { useChatApp } from '../chatAppContext'
import { roomListQuery } from '../queries'
import { isForumRoom } from './forumRooms'

export function useForumPost(
  roomId: string,
  searchParams: URLSearchParams,
  setSearchParams: SetURLSearchParams
): { isForum: boolean; postId: string | null; closePost: () => void } {
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const isForum = isForumRoom(rooms, roomId)
  return {
    isForum,
    postId: isForum ? searchParams.get('thread') : null,
    closePost: () => {
      setSearchParams(params => {
        params.delete('thread')
        params.delete('event')
        return params
      })
    }
  }
}
