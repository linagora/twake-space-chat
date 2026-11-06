import { type RoomList } from '@/application/ports/RoomList'
import { type Scribe } from '@/application/ports/Scribe'
import { offersScribe } from '@/domain/room'

/**
 * The Scribe, refusing a room that does not offer it (D215): a text of an
 * encrypted room (a draft, a message to translate) leaves the encryption
 * only when its owner turned that on, whatever the screen asks.
 */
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
