// Helpers of the specs of this folder: nothing in production imports them.
import { createClient, EventType, MatrixEvent, Room } from 'matrix-js-sdk'

export const ME = '@me:twake.app'
export const ROOM_ID = '!room:twake.app'

/** A text message of the room, a reply of a thread when it has a root. */
export const makeEvent = (
  eventId: string,
  sender: string,
  body: string,
  threadRootId?: string,
  ts = 1
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body,
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

/** An empty room of `ME`, with the threads on, without a network. */
export const makeRoom = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  return new Room(ROOM_ID, client, ME)
}

export const memoryStorage = (): Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
> => {
  const items = new Map<string, string>()
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: key => {
      items.delete(key)
    }
  }
}
