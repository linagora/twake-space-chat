import { useQueries, useQuery } from '@tanstack/react-query'

import { useChatApp } from '../chatAppContext'
import { permissionsQuery, roomListQuery } from '../queries'
import { type SpaceChoice } from './ParentSelect'

/**
 * The spaces the user may add a room to (`m.space.child`): the spaces of the
 * room list whose permissions say so.
 * Used by: CreateRoomView, for the « In the space » select.
 */
export function useWritableSpaces(): SpaceChoice[] {
  const { app, accountKey } = useChatApp()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const allSpaces = rooms.filter(entry => entry.room.isSpace)
  const permissions = useQueries({
    queries: allSpaces.map(entry =>
      permissionsQuery(app, accountKey, entry.room.id)
    )
  })
  return allSpaces.filter(
    (_, index) => permissions[index]?.data?.canAddChildren === true
  )
}
