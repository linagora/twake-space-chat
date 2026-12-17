import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { isEmbedded } from '@/app/embedSignIn'

import { createBase } from '../createPath'

export function useCreatedRoomComing(
  roomId: string,
  isSettled: boolean
): boolean {
  const state = useLocation().state as { createdRoomId?: string } | null
  return !isSettled && state?.createdRoomId === roomId
}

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
    goBack: () => {
      if (isFromRoom) {
        void navigate(location.pathname, { replace: true })
      } else if (location.key === 'default') {
        void navigate(createBase(location.pathname) || prefix || '/')
      } else void navigate(-1)
    },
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
