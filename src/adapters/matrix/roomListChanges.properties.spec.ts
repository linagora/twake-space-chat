import fc from 'fast-check'
import {
  ClientEvent,
  createClient,
  EventStatus,
  EventType,
  MatrixEvent,
  type MatrixClient,
  type Room,
  SlidingSyncEvent,
  ThreadEvent
} from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  type Extension,
  SlidingSync,
  SlidingSyncState,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import { keepRoomList } from '@/application/useCases/keepRoomList'

import { MatrixChatRepository } from './MatrixChatRepository'
import { liveState } from './liveState'
import { resetOnGap } from './resetOnGap'

const ME = '@me:twake.app'
const BOB = '@bob:twake.app'
const CAROL = '@carol:twake.app'
const PEOPLE = [ME, BOB, CAROL]
const ROOMS = ['!a:t', '!b:t', '!c:t', '!space:t', '!other-space:t']
const SPACES = ROOMS.slice(3)
const START = 1_800_000_000_000

const quiet: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  getChild: () => quiet
}

type Raw = MSC3575RoomData['required_state'][number] & {
  redacts?: string
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1)
    await new Promise(resolve => setImmediate(resolve))
}

class World {
  readonly client: MatrixClient
  readonly repository: MatrixChatRepository
  readonly #slidingSync: SlidingSync
  #endOfResponse: () => Promise<void> = () => Promise.resolve()
  #count = 0
  readonly #sent = new Map<string, string[]>()

  constructor() {
    this.client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: ME,
      timelineSupport: true,
      fetchFn: () => Promise.reject(new Error('no network'))
    })
    Object.assign(this.client, { clientOpts: { threadSupport: true } })
    this.client.sendReadReceipt = () => Promise.resolve({})
    this.client.setRoomReadMarkersHttpRequest = () => Promise.resolve({})
    this.#slidingSync = new SlidingSync(
      'https://matrix.twake.app',
      new Map(),
      {},
      this.client,
      30_000
    )
    resetOnGap(this.client, this.#slidingSync)
    this.repository = new MatrixChatRepository(this.client, this.#slidingSync)
    new SlidingSyncSdk(this.#slidingSync, this.client, {}, { logger: quiet })
    this.#slidingSync.registerExtension = (
      extension: Extension<object, object>
    ) => {
      this.#endOfResponse = async () => {
        await extension.onResponseComplete?.()
      }
    }
    this.repository.watchResponses()
  }

  raw(type: string, sender: string, content: object, stateKey?: string): Raw {
    this.#count += 1
    return {
      type,
      sender,
      event_id: `$${String(this.#count)}`,
      origin_server_ts: Date.now() + this.#count,
      content: content as Record<string, unknown>,
      ...(stateKey === undefined ? {} : { state_key: stateKey })
    } as Raw
  }

  known(roomId: string, pick: number): string {
    const ids = this.#sent.get(roomId) ?? []
    return ids[pick % Math.max(ids.length, 1)] ?? '$none'
  }

  async receive(
    roomId: string,
    data: Partial<MSC3575RoomData>,
    whileOpen: () => Promise<unknown> = () => Promise.resolve()
  ): Promise<void> {
    for (const event of data.timeline ?? [])
      if (event.type === 'm.room.message')
        this.#sent.set(roomId, [
          ...(this.#sent.get(roomId) ?? []),
          event.event_id
        ])
    const response = { pos: '1', lists: {}, rooms: {}, extensions: {} }
    this.#slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.RequestFinished,
      response
    )
    const applied = this.#slidingSync.emitPromised(
      SlidingSyncEvent.RoomData,
      roomId,
      {
        initial: false,
        required_state: [],
        timeline: [],
        ...data
      } as MSC3575RoomData
    )
    await whileOpen()
    await applied
    this.#slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.Complete,
      response
    )
    await this.#endOfResponse()
  }

  receiveState(roomId: string, event: Raw): Promise<void> {
    return this.receive(roomId, {
      required_state: [event]
    })
  }

  receiveAccountData(type: string, content: object): void {
    const previous = this.client.store.getAccountData(type)
    const event = new MatrixEvent({ type, content: { ...content } })
    this.client.store.storeAccountDataEvents([event])
    if (type === 'm.push_rules')
      this.client.setPushRules(content as { global: never })
    this.client.emit(ClientEvent.AccountData, event, previous)
  }

  room(roomId: string): Room {
    const room = this.client.getRoom(roomId)
    if (!room) throw new Error(`no room ${roomId}`)
    return room
  }

  async start(): Promise<void> {
    for (const roomId of ROOMS) {
      const isSpace = SPACES.includes(roomId)
      await this.receive(roomId, {
        initial: true,
        limited: true,
        prev_batch: 'p',
        joined_count: PEOPLE.length,
        required_state: [
          this.raw('m.room.create', ME, isSpace ? { type: 'm.space' } : {}, ''),
          this.raw('m.room.name', ME, { name: roomId }, ''),
          ...PEOPLE.map(id =>
            this.raw(
              'm.room.member',
              id,
              {
                membership: 'join',
                displayname: id,
                avatar_url: `mxc://t/${id}`
              },
              id
            )
          )
        ],
        timeline: isSpace
          ? []
          : [this.raw('m.room.message', ME, { msgtype: 'm.text', body: 'hi' })]
      })
    }
  }
}

interface Step {
  roomId: string
  by: string
  pick: number
  isOn: boolean
}
type Change = (world: World, step: Step) => Promise<void> | void

const text = (body: string, more: object = {}): object => ({
  msgtype: 'm.text',
  body,
  ...more
})
const timelineOf =
  (type: string, contentOf: (world: World, step: Step) => object): Change =>
  (world, step) =>
    world.receive(step.roomId, {
      timeline: [world.raw(type, step.by, contentOf(world, step))]
    })
const stateOf =
  (
    type: string,
    keyOf: (step: Step) => string,
    contentOf: (step: Step) => object
  ): Change =>
  (world, step) =>
    world.receiveState(
      step.roomId,
      world.raw(type, step.by, contentOf(step), keyOf(step))
    )
const pickRoom = ({ pick }: Step): string => ROOMS[pick % 3] ?? ''

const CHANGES: Record<string, Change> = {
  message: timelineOf('m.room.message', (_, { pick, isOn }) =>
    text(`message ${String(pick)}`, {
      'm.mentions': isOn ? { user_ids: [ME] } : {}
    })
  ),
  edit: timelineOf('m.room.message', (world, { roomId, pick }) => ({
    ...text('* edited'),
    'm.new_content': text('edited'),
    'm.relates_to': {
      rel_type: 'm.replace',
      event_id: world.known(roomId, pick)
    }
  })),
  reaction: timelineOf('m.reaction', (world, { roomId, pick }) => ({
    'm.relates_to': {
      rel_type: 'm.annotation',
      event_id: world.known(roomId, pick),
      key: '+1'
    }
  })),
  threadReply: timelineOf('m.room.message', (world, { roomId }) =>
    text('in a thread', {
      'm.relates_to': { rel_type: 'm.thread', event_id: world.known(roomId, 0) }
    })
  ),
  redaction: (world, { roomId, by, pick }) => {
    const redacts = world.known(roomId, pick)
    const event: Raw = {
      ...world.raw('m.room.redaction', by, { redacts }),
      redacts
    }
    return world.receive(roomId, {
      timeline: [event]
    })
  },
  gap: (world, { roomId, by }) =>
    world.receive(roomId, {
      limited: true,
      prev_batch: 'gap',
      timeline: [world.raw('m.room.message', by, text('after the gap'))]
    }),
  olderPage: (world, { roomId, by }) => {
    const room = world.room(roomId)
    const event = new MatrixEvent({
      ...world.raw('m.room.message', by, text('older')),
      room_id: roomId,
      origin_server_ts: START - 1000
    })
    room.addEventsToTimeline([event], true, false, room.getLiveTimeline(), 'p2')
  },
  ring: timelineOf(EventType.RTCNotification, (_, { isOn }) => ({
    notification_type: isOn ? 'ring' : 'notification',
    lifetime: 30_000,
    sender_ts: Date.now(),
    'm.mentions': { room: true }
  })),
  callMember: stateOf(
    EventType.GroupCallMemberPrefix,
    ({ by }) => `_${by}_D`,
    ({ isOn }) =>
      isOn
        ? {
            application: 'm.call',
            call_id: '',
            device_id: 'D',
            scope: 'm.room',
            expires: 60_000
          }
        : {}
  ),
  name: stateOf(
    'm.room.name',
    () => '',
    ({ pick, isOn }) => ({ name: isOn ? `name ${String(pick)}` : '' })
  ),
  avatar: stateOf(
    'm.room.avatar',
    () => '',
    ({ pick }) => ({ url: `mxc://t/${String(pick)}` })
  ),
  member: (world, { roomId, by, isOn, pick }) =>
    world.receiveState(
      roomId,
      world.raw(
        'm.room.member',
        by,
        {
          membership: isOn || by === ME ? 'join' : 'leave',
          displayname: `${by} ${String(pick)}`
        },
        by
      )
    ),
  tombstone: stateOf(
    'm.room.tombstone',
    () => '',
    step => ({
      replacement_room: pickRoom(step) === step.roomId ? '' : pickRoom(step)
    })
  ),
  spaceChild: (world, step) =>
    world.receiveState(
      SPACES[step.pick % 2] ?? '',
      world.raw(
        'm.space.child',
        ME,
        step.isOn ? { via: ['t'] } : {},
        pickRoom(step)
      )
    ),
  spaceParent: stateOf(
    'm.space.parent',
    ({ pick }) => SPACES[pick % 2] ?? '',
    ({ isOn }) => (isOn ? { via: ['t'] } : {})
  ),
  ownMembership: (world, { roomId, isOn }) => {
    world.room(roomId).updateMyMembership(isOn ? 'join' : 'leave')
  },
  receipt: (world, { roomId, by, pick }) => {
    world.room(roomId).addReceipt(
      new MatrixEvent({
        type: 'm.receipt',
        room_id: roomId,
        content: {
          [world.known(roomId, pick)]: {
            'm.read': { [by]: { ts: Date.now(), thread_id: 'main' } }
          }
        }
      })
    )
  },
  ownRead: async (world, { roomId, pick }) => {
    await world.repository.saveReadReceipts(roomId, [
      { threadId: 'main', eventId: world.known(roomId, pick) }
    ])
  },
  typing: (world, { roomId, by, isOn }) => {
    liveState(world.room(roomId))?.setTypingEvent(
      new MatrixEvent({
        type: 'm.typing',
        room_id: roomId,
        content: { user_ids: isOn ? [by] : [] }
      })
    )
  },
  localEcho: (world, { roomId, pick, isOn }) => {
    const room = world.room(roomId)
    const txnId = `txn${String(pick)}-${String(Math.random())}`
    const echo = new MatrixEvent({
      ...world.raw('m.room.message', ME, text('mine')),
      room_id: roomId,
      event_id: `~${txnId}`
    })
    echo.setTxnId(txnId)
    echo.setStatus(EventStatus.SENDING)
    room.addPendingEvent(echo, txnId)
    room.updatePendingEvent(
      echo,
      isOn ? EventStatus.SENT : EventStatus.NOT_SENT,
      isOn ? `$sent-${txnId}` : undefined
    )
  },
  roomTag: (world, { roomId, isOn }) => {
    world.room(roomId).addAccountData([
      new MatrixEvent({
        type: 'm.tag',
        content: { tags: isOn ? { 'm.favourite': {} } : {} }
      })
    ])
  },
  markedUnread: (world, { roomId, isOn }) => {
    world
      .room(roomId)
      .addAccountData([
        new MatrixEvent({ type: 'm.marked_unread', content: { unread: isOn } })
      ])
  },
  mute: (world, { roomId, isOn }) => {
    world.receiveAccountData('m.push_rules', {
      global: {
        override: isOn
          ? [{ rule_id: roomId, enabled: true, actions: [], conditions: [] }]
          : []
      }
    })
  },
  direct: (world, { roomId, by, isOn }) => {
    world.receiveAccountData('m.direct', isOn ? { [by]: [roomId] } : {})
  },
  ignored: (world, { by, isOn }) => {
    world.receiveAccountData('m.ignored_user_list', {
      ignored_users: isOn && by !== ME ? { [by]: {} } : {}
    })
  },
  prefs: (world, { roomId, isOn }) => {
    world.receiveAccountData('app.twake.chat.room_notification_prefs', {
      rooms: { [roomId]: { follow_all_threads: isOn } }
    })
  },
  time: (_, { pick }) => {
    jest.setSystemTime(Date.now() + (pick + 1) * 5_000)
  }
}

const stepArb = fc.record({
  change: fc.constantFrom(...Object.keys(CHANGES)),
  roomId: fc.constantFrom(...ROOMS.slice(0, 3)),
  by: fc.constantFrom(...PEOPLE),
  pick: fc.nat(11),
  isOn: fc.boolean(),
  isReadAtOnce: fc.boolean()
})

const readAll = async (
  list: Pick<
    MatrixChatRepository['roomList'],
    'fetchRoomList' | 'fetchRoomReadStates'
  >
): Promise<unknown> => ({
  items: await list.fetchRoomList(),
  states: await list.fetchRoomReadStates()
})

describe('the rows of the room list sent as changes', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: START, doNotFake: ['setImmediate'] })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('are the rows a full read gives, whatever changed and whenever they were read', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(stepArb, { minLength: 30, maxLength: 30 }),
        async steps => {
          jest.setSystemTime(START)
          const world = new World()
          const { roomList } = world.repository
          const kept = keepRoomList(roomList)
          await world.start()
          await readAll(kept)
          for (const step of steps) {
            await CHANGES[step.change]?.(world, step)
            if (step.isReadAtOnce) await readAll(kept)
            await settle()

            expect({ step, ...((await readAll(kept)) as object) }).toEqual({
              step,
              ...((await readAll(roomList)) as object)
            })
          }
        }
      ),
      { numRuns: 60 }
    )
  }, 120_000)

  it.each<[string, (world: World) => Promise<() => unknown>]>([
    [
      'the ring of a call still on ends, with no event to say so',
      async world => {
        world.receiveAccountData('m.direct', { [BOB]: ['!a:t'] })
        const step = {
          roomId: '!a:t',
          by: BOB,
          pick: 0,
          isOn: true,
          isReadAtOnce: false
        }
        await CHANGES.callMember?.(world, step)
        await CHANGES.ring?.(world, step)
        return () => {
          jest.setSystemTime(Date.now() + 40_000)
        }
      }
    ],
    [
      'the members of the room are loaded',
      world => {
        const members = liveState(world.room('!a:t'))
        members?.markOutOfBandMembersStarted()
        const dan = '@dan:twake.app'
        const member = new MatrixEvent({
          ...world.raw(
            'm.room.member',
            dan,
            { membership: 'join', displayname: 'Dan' },
            dan
          ),
          room_id: '!a:t'
        })
        const last = world.raw('m.room.message', dan, text('hello'))
        return world.receive('!a:t', { timeline: [last] }).then(() => () => {
          members?.setOutOfBandMembers([member])
        })
      }
    ],
    [
      'a read is kept, though the next receipt of the same call fails',
      async world => {
        await world.receive('!a:t', {
          timeline: [world.raw('m.room.message', BOB, text('unread'))]
        })
        await world.repository.saveReadReceipts('!a:t', [
          { threadId: 'main', eventId: world.known('!a:t', 0) }
        ])
        await settle()
        const targets = [
          { threadId: 'main', eventId: world.known('!a:t', 1) },
          { threadId: '$gone', eventId: '$gone' }
        ]
        return () => world.repository.saveReadReceipts('!a:t', targets)
      }
    ],
    [
      'an edit is applied after its event',
      async world => {
        const step = {
          roomId: '!a:t',
          by: BOB,
          pick: 0,
          isOn: false,
          isReadAtOnce: false
        }
        await CHANGES.message?.(world, step)
        const last = world.room('!a:t').getLiveTimeline().getEvents().at(-1)
        return () => {
          last?.makeReplaced(
            new MatrixEvent({
              ...world.raw('m.room.message', BOB, {
                ...text('* edited'),
                'm.new_content': text('edited'),
                'm.relates_to': {
                  rel_type: 'm.replace',
                  event_id: last.getId()
                }
              }),
              room_id: '!a:t'
            })
          )
        }
      }
    ],
    [
      'a thread learns that the user takes part',
      async world => {
        const room = world.room('!a:t')
        const root = new MatrixEvent({
          ...world.raw('m.room.message', BOB, text('root')),
          room_id: '!a:t'
        })
        const thread = room.createThread(root.getId() ?? '', root, [], false)
        await settle()
        return () => {
          jest
            .spyOn(thread, 'hasCurrentUserParticipated', 'get')
            .mockReturnValue(true)
          thread.emit(ThreadEvent.Update, thread)
        }
      }
    ]
  ])('are read again when %s', async (_, prepare) => {
    const world = new World()
    const { roomList } = world.repository
    const kept = keepRoomList(roomList)
    await world.start()
    const change = await prepare(world)
    await settle()
    const before = await readAll(kept)

    await change()

    const after = await readAll(kept)
    expect(after).not.toEqual(before)
    expect(after).toEqual(await readAll(roomList))
  })

  it('leave out the half of a room read while its response is applied', async () => {
    const world = new World()
    const { roomList } = world.repository
    const kept = keepRoomList(roomList)
    await world.start()
    for (const event of [
      world.raw('m.room.name', ME, { name: '' }, ''),
      world.raw('m.room.member', CAROL, { membership: 'leave' }, CAROL)
    ])
      await world.receiveState('!a:t', event)

    await world.receive(
      '!a:t',
      { timeline: [world.raw('m.room.message', BOB, text('one'))] },
      async () => {
        await settle()
        await readAll(kept)
        // As the SDK does at the end of a room, without an event
        world
          .room('!a:t')
          .setMSC4186SummaryData(
            [{ user_id: BOB, avatar_url: 'mxc://t/hero' }],
            PEOPLE.length,
            0
          )
      }
    )

    expect(await readAll(kept)).toEqual(await readAll(roomList))
  })

  it('send the one room that changed, and nothing when none did', async () => {
    const world = new World()
    const { roomList } = world.repository
    await world.start()
    const first = await roomList.fetchRoomListChanges(null)
    expect(first.rows).toHaveLength(ROOMS.length)

    await world.receive('!b:t', {
      timeline: [world.raw('m.room.message', BOB, text('new'))]
    })
    const second = await roomList.fetchRoomListChanges(first.version)
    expect(second.rows.map(row => row.item.room.id)).toEqual(['!b:t'])
    expect(second.roomIds).toBeUndefined()

    const third = await roomList.fetchRoomListChanges(second.version)
    expect(third).toEqual({ version: second.version, rows: [] })
  })
})
