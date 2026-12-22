import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

export const ME = '@me:twake.app'
export const ROOM_ID = '!room:twake.app'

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

export const makeRoom = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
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

export function makeSpaceRoom(
  bridge: string,
  members: readonly string[] = []
): Room {
  const room = makeRoom()
  const state = (
    type: string,
    stateKey: string,
    content: object
  ): MatrixEvent =>
    new MatrixEvent({
      type,
      state_key: stateKey,
      sender: bridge,
      event_id: `$${type}${stateKey}`,
      room_id: ROOM_ID,
      content
    })
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      state(EventType.RoomCreate, '', { creator: bridge }),
      state(EventType.RoomCanonicalAlias, '', {
        alias: '#twake-space-0f3a:twake.app'
      }),
      ...[bridge, ...members].map(id =>
        state(EventType.RoomMember, id, { membership: 'join' })
      )
    ])
  return room
}

export interface StateSpec {
  type: string
  stateKey?: string
  content: object
  sender?: string
}

export function makeStateRoom(events: readonly StateSpec[]): Room {
  const room = makeRoom()
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents(
      events.map(
        ({ type, stateKey = '', content, sender = ME }, index) =>
          new MatrixEvent({
            type,
            state_key: stateKey,
            sender,
            event_id: `$state${String(index)}`,
            room_id: ROOM_ID,
            content
          })
      )
    )
  room.recalculate()
  return room
}

export const joined = (...ids: string[]): StateSpec[] =>
  ids.map(id => ({
    type: EventType.RoomMember,
    stateKey: id,
    content: { membership: 'join' },
    sender: id
  }))
