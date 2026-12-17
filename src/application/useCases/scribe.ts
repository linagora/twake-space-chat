import { type RoomList } from '@/application/ports/RoomList'
import { type Scribe } from '@/application/ports/Scribe'
import { offersScribe } from '@/domain/room'

export function makeGuardedScribe(scribe: Scribe, roomList: RoomList): Scribe {
  return {
    host: () => scribe.host(),
    isSignedIn: () => scribe.isSignedIn(),
    signIn: () => scribe.signIn(),
    rewrite: async (roomId, prompt, text) => {
      const rooms = await roomList.fetchRoomList()
      const entry = rooms.find(item => item.room.id === roomId)
      if (!entry || !offersScribe(entry.room)) {
        throw new Error('scribe_not_offered')
      }
      return scribe.rewrite(roomId, prompt, text)
    }
  }
}
