// Lead, 2026-11-21, follow-up of D774: an empty duplicate DM is left out of
// the list while the person has another direct room with a message. But a
// row with no message may only lack one in the window the sync loaded: its
// last message is read later from the server (beyond the sync). The need:
// only a room KNOWN empty is left out, its loaded timeline starting at its
// m.room.create with nothing in it that lists a room; a call ring, a sticker
// or a poll in it lists it again. Read through the list the screen gets: the
// real repository on a real client, the use case of the list on top; only
// the network is absent.
import {
  createClient,
  Direction,
  EventType,
  type MatrixClient,
  MatrixEvent,
  Room,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'

import { makeFetchRoomList } from '@/application/useCases/fetchRoomList'

import { MatrixChatRepository } from './MatrixChatRepository'

const ME = '@alice:twake.app'
const BOB = '@bob:twake.app'
const ADOPTED = '!adopted:twake.app'
const EMPTY = '!empty:twake.app'

type Raw = Record<string, unknown> & { type: string }

let n = 0
const event = (roomId: string, raw: Raw): MatrixEvent =>
  new MatrixEvent({
    event_id: `$e${String((n += 1))}`,
    room_id: roomId,
    sender: BOB,
    origin_server_ts: n,
    content: {},
    ...raw
  })

const CREATE: Raw = { type: EventType.RoomCreate, state_key: '', sender: ME }
const MEMBERS: Raw[] = [
  {
    type: EventType.RoomMember,
    state_key: ME,
    sender: ME,
    content: { membership: 'join' }
  },
  {
    type: EventType.RoomMember,
    state_key: BOB,
    content: { membership: 'join' }
  }
]
const TEXT: Raw = {
  type: EventType.RoomMessage,
  content: { msgtype: 'm.text', body: 'hello' }
}

/**
 * The client and the list over it. `empty`: the events of the live timeline
 * of the second DM with Bob, after its state; `isFromCreation` false: the
 * timeline loaded does not reach the creation (a page of history beyond it,
 * whose last message the server has not answered yet).
 */
async function listWith(
  empty: Raw[],
  { isFromCreation = true }: { isFromCreation?: boolean } = {}
): Promise<string[]> {
  const client: MatrixClient = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  jest
    .spyOn(client, 'getAccountData')
    .mockImplementation(type =>
      type === EventType.Direct
        ? new MatrixEvent({ type, content: { [BOB]: [EMPTY, ADOPTED] } })
        : undefined
    )
  // The last message beyond the window: asked, not answered yet
  jest
    .spyOn(client, 'createMessagesRequest')
    .mockReturnValue(new Promise(() => undefined))
  const repository = new MatrixChatRepository(client, slidingSync)
  const add = async (
    roomId: string,
    events: Raw[],
    fromCreation: boolean
  ): Promise<void> => {
    const room = new Room(roomId, client, ME)
    room.updateMyMembership('join')
    const timeline = room.getLiveTimeline()
    timeline.initialiseState([])
    timeline.setPaginationToken(fromCreation ? null : 'p1', Direction.Backward)
    await room.addLiveEvents(
      [...(fromCreation ? [CREATE] : []), ...MEMBERS, ...events].map(raw =>
        event(roomId, raw)
      ),
      { addToState: false }
    )
    client.store.storeRoom(room)
    const data: Partial<MSC3575RoomData> = {
      required_state: [
        {
          type: EventType.RoomCreate,
          state_key: '',
          content: {},
          sender: ME,
          event_id: `$create${roomId}`,
          origin_server_ts: 0
        }
      ],
      timeline: []
    }
    slidingSync.emit(SlidingSyncEvent.RoomData, roomId, data as MSC3575RoomData)
  }
  await add(ADOPTED, [TEXT], true)
  await add(EMPTY, empty, isFromCreation)
  const list = await makeFetchRoomList({
    chatRepository: { fetchSyncState: () => Promise.resolve('ready') },
    roomList: repository.roomList,
    accountPrefs: repository.accountPrefs
  })()
  return list.map(entry => entry.room.id).sort()
}

const BOTH = [ADOPTED, EMPTY].sort()

/** What lists an empty direct room again, beside messages (D577, D54). */
const LISTING: [string, Raw][] = [
  [
    'a call ring (m.call.invite)',
    {
      type: 'm.call.invite',
      content: { call_id: 'c1', version: '1', lifetime: 60_000, offer: {} }
    }
  ],
  [
    'a call ring (org.matrix.msc4075.rtc.notification)',
    {
      type: 'org.matrix.msc4075.rtc.notification',
      content: { notification_type: 'ring', 'm.mentions': {} }
    }
  ],
  [
    'a call ring (m.rtc.notification)',
    {
      type: 'm.rtc.notification',
      content: { notification_type: 'ring', 'm.mentions': {} }
    }
  ],
  [
    'a sticker',
    {
      type: EventType.Sticker,
      content: { body: 'cat', url: 'mxc://twake.app/cat', info: {} }
    }
  ],
  [
    'a poll',
    {
      type: 'org.matrix.msc3381.poll.start',
      content: {
        'org.matrix.msc3381.poll.start': {
          question: { 'org.matrix.msc1767.text': 'Lunch?' },
          kind: 'org.matrix.msc3381.poll.disclosed',
          max_selections: 1,
          answers: [
            { id: 'a', 'org.matrix.msc1767.text': 'Yes' },
            { id: 'b', 'org.matrix.msc1767.text': 'No' }
          ]
        },
        'org.matrix.msc1767.text': 'Lunch?'
      }
    }
  ]
]

describe('the list leaves out only a direct room known to be empty (D774)', () => {
  // Guard: the cases below differ from it by one event, or by the start of
  // the timeline, so that none passes for another reason
  it('leaves out the second direct room with a person when its timeline starts at its creation and holds no message', async () => {
    await expect(listWith([])).resolves.toEqual([ADOPTED])
  })

  it('lists the direct room whose loaded timeline does not reach its creation, with no message yet', async () => {
    await expect(listWith([], { isFromCreation: false })).resolves.toEqual(BOTH)
  })

  // From the person: it may count unread too. From the user: nothing to
  // read, the room is listed because it is no longer empty alone
  it.each(
    [BOB, ME].flatMap(sender =>
      LISTING.map(
        ([what, raw]) =>
          [
            what,
            sender === ME ? 'the user' : 'the person',
            { ...raw, sender }
          ] as const
      )
    )
  )(
    'lists the empty direct room again once it holds %s sent by %s',
    async (_, _sender, raw) => {
      await expect(listWith([raw])).resolves.toEqual(BOTH)
    }
  )
})
