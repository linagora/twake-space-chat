import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { isEmbedded } from '@/app/embedSignIn'

import { createBase } from '../createPath'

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
    // frame keeps its one room (D144), so it goes back to it
    openRoom: roomId => {
      void navigate(
        isFromRoom
          ? location.pathname
          : `${prefix}/rooms/${encodeURIComponent(roomId)}`,
        { replace: true }
      )
    }
  }
}
