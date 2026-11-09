// The placement noted from the screen (callPlacement): apart from it so that
// the store stays free of the router and of the queries
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useMatch } from 'react-router'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { roomIdOfRoute } from '@/domain/roomRoute'

import { useChatApp } from '../chatAppContext'
import { roomListQuery } from '../queries'
import { notePlacement } from './callPlacement'
import { useCallRoomId } from './useCall'

/** The call, the room on screen, and the rooms (fetched during a call only). */
export interface ShownCall {
  callRoomId: string | null
  shownRoomId: string | null
  rooms: readonly RoomListEntry[] | undefined
}

/**
 * The room of the call and the room the screen shows now, read from the route
 * (its alias resolved with the room list, fetched only during a call).
 *
 * Used by: useNotePlacement, FloatingCall.
 */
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

/**
 * Notes what the screen shows (`notePlacement`) each time the room on screen
 * or the call changes, the end of the call too, which resets the placement.
 *
 * How it works: an Effect on `useShownCall`, mounted with or without a call:
 * FloatingCall holds it during a call, FramedShell outside one (its end
 * included). While the chunk of FloatingCall loads nothing is noted, which
 * loses nothing: `placeCall` compares with the last room noted.
 *
 * Used by: FramedShell (AppFrame), FloatingCall.
 */
export function useNotePlacement(): ShownCall {
  const shown = useShownCall()
  const { shownRoomId, callRoomId } = shown
  useEffect(() => {
    notePlacement({ shownRoomId, callRoomId })
  }, [shownRoomId, callRoomId])
  return shown
}
