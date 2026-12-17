import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useMatch } from 'react-router'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { roomIdOfRoute } from '@/domain/roomRoute'

import { useChatApp } from '../chatAppContext'
import { roomListQuery } from '../queries'
import { notePlacement } from './callPlacement'
import { useCallRoomId } from './useCall'

export interface ShownCall {
  callRoomId: string | null
  shownRoomId: string | null
  rooms: readonly RoomListEntry[] | undefined
}

function useShownCall(): ShownCall {
  const { app, accountKey } = useChatApp()
  const callRoomId = useCallRoomId()
  const route = useMatch('/rooms/:roomId/*')?.params.roomId
  const { data: rooms } = useQuery({
    ...roomListQuery(app, accountKey),
    enabled: callRoomId !== null
  })
  const shownRoomId =
    route === undefined
      ? null
      : roomIdOfRoute(
          route,
          (rooms ?? []).map(({ room }) => room)
        )
  return { callRoomId, shownRoomId, rooms }
}

export function useNotePlacement(): ShownCall {
  const shown = useShownCall()
  const { shownRoomId, callRoomId } = shown
  useEffect(() => {
    notePlacement({ shownRoomId, callRoomId })
  }, [shownRoomId, callRoomId])
  return shown
}
