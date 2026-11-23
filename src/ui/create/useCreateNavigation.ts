import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { isEmbedded } from '@/app/embedSignIn'

import { createBase } from '../createPath'

/**
 * Whether the room on screen is one the user just created that the sync has
 * yet to bring: theirs, so nothing a room they are not in needs is asked.
 * How it works: `openRoom` names the new room in the state of its navigation,
 * read here with `useLocation`. That state outlives a reload, and the user
 * may have left the room since: once the room had its time to arrive
 * (`isSettled`), it is a room like any other.
 * Used by: useConversationRoom.
 */
export function useCreatedRoomComing(
  roomId: string,
  isSettled: boolean
): boolean {
  const state = useLocation().state as { createdRoomId?: string } | null
  return !isSettled && state?.createdRoomId === roomId
}

/**
 * Where Create goes: back where the user was (or to the room it was opened
 * from, `?create=`), and into the new room once it exists.
 * Used by: CreateRoomView.
 */
export function useCreateNavigation(): {
  goBack: () => void
  openRoom: (roomId: string) => void
} {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const prefix = isEmbedded(location.pathname) ? '/embed' : ''
  const isFromRoom = searchParams.has('create')
  return {
    // Back where the user was; to the list when the page opened here
    goBack: () => {
      if (isFromRoom) {
        // Made from the room route (`?create=`): back to the room itself
        void navigate(location.pathname, { replace: true })
      } else if (location.key === 'default') {
        void navigate(createBase(location.pathname) || prefix || '/')
      } else void navigate(-1)
    },
    // The new room replaces this page in the history; from `?create=` the
    // frame keeps its one room (D144), so it goes back to it. The state
    // names the new room for the conversation (`useCreatedRoomComing`)
    openRoom: roomId => {
      void navigate(
        isFromRoom
          ? location.pathname
          : `${prefix}/rooms/${encodeURIComponent(roomId)}`,
        { replace: true, state: { createdRoomId: roomId } }
      )
    }
  }
}
