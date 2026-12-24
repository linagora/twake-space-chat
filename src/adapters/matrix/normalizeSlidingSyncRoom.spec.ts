import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { aRoom } from '@/test/builders'

import {
  getParentSpaceIds,
  getSpaceRooms,
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'

const SPACE_ID = '!space:twake.app'
const ROOM_ID = '!room:twake.app'

const makeStateEvent = (
  type: string,
  content: Record<string, unknown>,
  stateKey = ''
): IStateEvent => ({
  type,
  content,
  state_key: stateKey,
  event_id: `$${type}${stateKey}`,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

const MODERATOR = '@mod:twake.app'

const OWNER_POWER_LEVELS = makeStateEvent('m.room.power_levels', {
  users: { '@alice:twake.app': 100, [MODERATOR]: 50 }
})

const sentBy = (sender: string, event: IStateEvent): IStateEvent => ({
  ...event,
  sender,
  event_id: `${event.event_id}-${sender}`
})

const makeMessage = (
  eventId: string,
  threadRootId?: string
): MSC3575RoomData['timeline'][number] => ({
  type: 'm.room.message',
  content: {
    msgtype: 'm.text',
    body: 'hello',
    ...(threadRootId && {
      'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
    })
  },
  event_id: eventId,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

const makeRoomData = (
  overrides: Partial<MSC3575RoomData> = {}
): Partial<MSC3575RoomData> => ({
  name: 'General',
  initial: true,
  required_state: [makeStateEvent('m.room.create', {})],
  timeline: [],
  ...overrides
})

describe('normalizeSlidingSyncRoom', () => {
  it('maps a room where everyone posts to a discussion', () => {
    const { room } = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())

    expect(room).toEqual(
      aRoom({ id: ROOM_ID, createdAt: 0, isEncrypted: false })
    )
  })

  it('maps a room where posting is restricted to a broadcast', () => {
    const { room } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.power_levels', { events_default: 50 })
        ]
      })
    )

    expect(room.kind).toBe('broadcast')
    expect(room.postPowerLevel).toBe(50)
  })

  it('maps a room where only messages are restricted to a broadcast', () => {
    const { room } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.power_levels', {
            events_default: 0,
            events: { 'm.room.message': 50 }
          })
        ]
      })
    )

    expect(room.kind).toBe('broadcast')
    expect(room.postPowerLevel).toBe(50)
  })

  it('maps a room created as a voice room, and keeps it between responses (D61)', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'app.twake.chat.voice_room' })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Lounge' }, first)

    expect(first.room.isVoice).toBe(true)
    expect(first.room.isSpace).toBe(false)
    expect(next.room.isVoice).toBe(true)
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, makeRoomData()).room.isVoice
    ).toBeUndefined()
  })

  it('maps a room created as a forum, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'app.twake.chat.forum' })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(
      ROOM_ID,
      { name: 'Bugs & idées' },
      first
    )

    expect(first.room.isForum).toBe(true)
    expect(first.room.isSpace).toBe(false)
    expect(first.room.isVoice).toBeFalsy()
    expect(next.room.isForum).toBe(true)
  })

  it('does not take a channel, a voice room or a Broadcast for a forum', () => {
    const typeOf = (type?: string): boolean | undefined =>
      normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', type ? { type } : {})
          ]
        })
      ).room.isForum

    expect(typeOf()).toBeFalsy()
    expect(typeOf('app.twake.chat.voice_room')).toBeFalsy()
    expect(typeOf('app.twake.chat.page')).toBeFalsy()
    expect(typeOf('m.space')).toBeFalsy()
  })

  it('maps a room created as the notes of the user, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'app.twake.chat.notes' })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'My notes' }, first)

    expect(first.room.isNotes).toBe(true)
    expect(first.room.isSpace).toBe(false)
    expect(next.room.isNotes).toBe(true)
  })

  it('leaves isNotes absent on any other room', () => {
    const voice = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'app.twake.chat.voice_room' })
        ]
      })
    )

    expect('isNotes' in voice.room).toBe(false)
    expect(
      'isNotes' in normalizeSlidingSyncRoom(ROOM_ID, makeRoomData()).room
    ).toBe(false)
  })

  it('dates the room by its m.room.create, and keeps it between responses', () => {
    const create = {
      ...makeStateEvent('m.room.create', {}),
      origin_server_ts: 1_791_460_800_000
    }
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({ required_state: [create] })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Lounge' }, first)

    expect(first.room.createdAt).toBe(1_791_460_800_000)
    expect(next.room.createdAt).toBe(1_791_460_800_000)
  })

  it('knows a room the user is alone in, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(ROOM_ID, {
      ...makeRoomData(),
      joined_count: 1
    })
    expect(first.room.isAlone).toBe(true)
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, { name: 'Lounge' }, first).room.isAlone
    ).toBe(true)
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, { joined_count: 2 }, first).room.isAlone
    ).toBeUndefined()
  })

  it('knows an encrypted room, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.encryption', {
            algorithm: 'm.megolm.v1.aes-sha2'
          })
        ]
      })
    )
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Secret' }, first)

    expect(first.room.isEncrypted).toBe(true)
    expect(next.room.isEncrypted).toBe(true)
  })

  it('says a created room without encryption is in the clear, and keeps it between responses', () => {
    const first = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())
    const next = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Calm' }, first)

    expect(first.room.isEncrypted).toBe(false)
    expect(next.room.isEncrypted).toBe(false)
  })

  it('does not call a room in the clear before its m.room.create is known', () => {
    const { room } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({ required_state: [] })
    )

    expect(room.isEncrypted).toBeUndefined()
  })

  it('knows a room in the clear whose encryption is turned on later', () => {
    const clear = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())
    const encrypted = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        required_state: [
          makeStateEvent('m.room.encryption', {
            algorithm: 'm.megolm.v1.aes-sha2'
          })
        ]
      },
      clear
    )

    expect(clear.room.isEncrypted).toBe(false)
    expect(encrypted.room.isEncrypted).toBe(true)
  })

  it('knows a room whose owner turned its public page on, until they turn it off (D178)', () => {
    const on = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('app.twake.chat.public_page', { enabled: true })
        ]
      })
    )
    const kept = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Calm' }, on)
    const off = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        required_state: [
          makeStateEvent('app.twake.chat.public_page', { enabled: false })
        ]
      },
      kept
    )

    expect(on.room.hasPublicPage).toBe(true)
    expect(kept.room.hasPublicPage).toBe(true)
    expect(off.room.hasPublicPage).toBeUndefined()
  })

  it('knows a room with its GIFs off, until its owner turns them back on (D146)', () => {
    const off = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          OWNER_POWER_LEVELS,
          makeStateEvent('app.twake.chat.gifs', { enabled: false })
        ]
      })
    )
    const kept = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Calm' }, off)
    const on = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        required_state: [
          makeStateEvent('app.twake.chat.gifs', { enabled: true })
        ]
      },
      kept
    )

    expect(off.room.gifsOff).toBe(true)
    expect(kept.room.gifsOff).toBe(true)
    expect(on.room.gifsOff).toBeUndefined()
  })

  it('knows a room whose owner turned the Scribe on, until they turn it off (D215)', () => {
    const on = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        required_state: [
          OWNER_POWER_LEVELS,
          makeStateEvent('app.twake.chat.scribe', { enabled: true })
        ]
      })
    )
    const kept = normalizeSlidingSyncRoom(ROOM_ID, { name: 'Calm' }, on)
    const off = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        required_state: [
          makeStateEvent('app.twake.chat.scribe', { enabled: false })
        ]
      },
      kept
    )

    expect(on.room.scribeOn).toBe(true)
    expect(kept.room.scribeOn).toBe(true)
    expect(off.room.scribeOn).toBeUndefined()
  })

  describe('a switch of the owner set by someone else (D215, D146)', () => {
    const scribeOn = makeStateEvent('app.twake.chat.scribe', { enabled: true })
    const gifsOff = makeStateEvent('app.twake.chat.gifs', { enabled: false })

    it('keeps the Scribe off when a moderator turned it on', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.encryption', {}),
            sentBy(MODERATOR, scribeOn),
            OWNER_POWER_LEVELS
          ]
        })
      )

      expect(room.scribeOn).toBeUndefined()
    })

    it('turns the Scribe on when the owner did, whatever the order of the state', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.encryption', {}),
            scribeOn,
            OWNER_POWER_LEVELS
          ]
        })
      )

      expect(room.scribeOn).toBe(true)
    })

    it('judges a later response by the power levels of an earlier one', () => {
      const first = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({ required_state: [OWNER_POWER_LEVELS] })
      )
      const byModerator = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [sentBy(MODERATOR, scribeOn)] },
        first
      )
      const byOwner = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [scribeOn] },
        byModerator
      )

      expect(byModerator.room.scribeOn).toBeUndefined()
      expect(byOwner.room.scribeOn).toBe(true)
    })

    const ALICE_DEMOTED = makeStateEvent('m.room.power_levels', {
      users: { '@alice:twake.app': 50, [MODERATOR]: 100 }
    })
    const MODERATOR_PROMOTED = makeStateEvent('m.room.power_levels', {
      users: { '@alice:twake.app': 100, [MODERATOR]: 100 }
    })

    it('turns the Scribe off when its owner is no longer an owner', () => {
      const on = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({ required_state: [scribeOn, OWNER_POWER_LEVELS] })
      )
      const demoted = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [ALICE_DEMOTED] },
        on
      )

      expect(on.room.scribeOn).toBe(true)
      expect(demoted.room.scribeOn).toBeUndefined()
    })

    it('turns the Scribe on once the moderator who asked for it becomes an owner', () => {
      const asked = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [sentBy(MODERATOR, scribeOn), OWNER_POWER_LEVELS]
        })
      )
      const promoted = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [MODERATOR_PROMOTED] },
        asked
      )

      expect(asked.room.scribeOn).toBeUndefined()
      expect(promoted.room.scribeOn).toBe(true)
    })

    it('gives the GIFs back when their owner is no longer an owner', () => {
      const off = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({ required_state: [gifsOff, OWNER_POWER_LEVELS] })
      )
      const demoted = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [ALICE_DEMOTED] },
        off
      )

      expect(off.room.gifsOff).toBe(true)
      expect(demoted.room.gifsOff).toBeUndefined()
    })

    it('turns the GIFs off once the moderator who asked for it becomes an owner', () => {
      const asked = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [sentBy(MODERATOR, gifsOff), OWNER_POWER_LEVELS]
        })
      )
      const promoted = normalizeSlidingSyncRoom(
        ROOM_ID,
        { required_state: [MODERATOR_PROMOTED] },
        asked
      )

      expect(asked.room.gifsOff).toBeUndefined()
      expect(promoted.room.gifsOff).toBe(true)
    })

    it('turns the Scribe on for a creator of a room v12, above every level', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', { room_version: '12' }),
            makeStateEvent('m.room.power_levels', {
              users: { [MODERATOR]: 50 }
            }),
            scribeOn
          ]
        })
      )

      expect(room.scribeOn).toBe(true)
    })

    it('turns the Scribe on for an additional creator of a room v12, above every level', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', {
              room_version: '12',
              additional_creators: [MODERATOR]
            }),
            makeStateEvent('m.room.power_levels', {
              users: { [MODERATOR]: 50 }
            }),
            sentBy(MODERATOR, scribeOn)
          ]
        })
      )

      expect(room.scribeOn).toBe(true)
    })

    it('keeps the Scribe off for the creator of a room without a version (v1) below the top level', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', {}),
            makeStateEvent('m.room.power_levels', {
              users: { '@alice:twake.app': 50 }
            }),
            scribeOn
          ]
        })
      )

      expect(room.scribeOn).toBeUndefined()
    })

    it('keeps the GIFs when a moderator turned them off', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [sentBy(MODERATOR, gifsOff), OWNER_POWER_LEVELS]
        })
      )

      expect(room.gifsOff).toBeUndefined()
    })

    it('turns the GIFs off when the owner did', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({ required_state: [gifsOff, OWNER_POWER_LEVELS] })
      )

      expect(room.gifsOff).toBe(true)
    })
  })

  describe('members add channels to a space (D952)', () => {
    const spaceWith = (
      levels: Record<string, unknown>
    ): ReturnType<typeof normalizeSlidingSyncRoom> =>
      normalizeSlidingSyncRoom(
        SPACE_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', { type: 'm.space' }),
            makeStateEvent('m.room.power_levels', levels)
          ]
        })
      )

    it('is on when m.space.child asks no more than users_default', () => {
      expect(
        spaceWith({ users_default: 0, events: { 'm.space.child': 0 } }).room
          .membersAddChannels
      ).toBe(true)
      expect(
        spaceWith({ users_default: 10, events: { 'm.space.child': 10 } }).room
          .membersAddChannels
      ).toBe(true)
    })

    it('is off when m.space.child asks more than users_default', () => {
      expect(
        spaceWith({ users_default: 0, events: { 'm.space.child': 50 } }).room
          .membersAddChannels
      ).toBeUndefined()
    })

    it('is off without the key: state_default applies, not events_default', () => {
      expect(
        spaceWith({ users_default: 0, events_default: 0, state_default: 50 })
          .room.membersAddChannels
      ).toBeUndefined()
    })

    it('turns off when the key is removed in a later power levels event', () => {
      const on = spaceWith({ users_default: 0, events: { 'm.space.child': 0 } })
      const off = normalizeSlidingSyncRoom(
        SPACE_ID,
        {
          required_state: [
            makeStateEvent('m.room.power_levels', {
              users_default: 0,
              state_default: 50
            })
          ]
        },
        on
      )

      expect(on.room.membersAddChannels).toBe(true)
      expect(off.room.membersAddChannels).toBeUndefined()
    })

    it('is said of a space only', () => {
      const { room } = normalizeSlidingSyncRoom(
        ROOM_ID,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.power_levels', {
              users_default: 0,
              events: { 'm.space.child': 0 }
            })
          ]
        })
      )

      expect(room.membersAddChannels).toBeUndefined()
    })
  })

  it('maps a direct room and a space', () => {
    const direct = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({ is_dm: true })
    )
    const space = normalizeSlidingSyncRoom(
      SPACE_ID,
      makeRoomData({
        required_state: [makeStateEvent('m.room.create', { type: 'm.space' })]
      })
    )

    expect(direct.room.kind).toBe('direct')
    expect(space.room.isSpace).toBe(true)
  })

  it('reads the unread counts and the latest message of the timeline', () => {
    const { readState } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        notification_count: 3,
        highlight_count: 1,
        timeline: [
          makeMessage('$first'),
          makeMessage('$last'),
          makeStateEvent('m.room.topic', { topic: 'Welcome' })
        ]
      })
    )

    expect(readState.main).toEqual({
      unreadCount: 3,
      mentionCount: 1,
      latestEventId: '$last'
    })
  })

  it('points the main timeline at its own latest message, not at a thread reply', () => {
    const { readState } = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        timeline: [makeMessage('$main'), makeMessage('$reply', '$main')]
      })
    )

    expect(readState.main.latestEventId).toBe('$main')
  })

  it('keeps what an incremental response does not repeat', () => {
    const initial = normalizeSlidingSyncRoom(
      ROOM_ID,
      makeRoomData({
        notification_count: 3,
        required_state: [
          makeStateEvent('m.room.power_levels', { events_default: 50 })
        ],
        timeline: [makeMessage('$first')]
      })
    )

    const updated = normalizeSlidingSyncRoom(
      ROOM_ID,
      { notification_count: 0 },
      initial
    )

    expect(updated.room).toEqual(initial.room)
    expect(updated.readState.main).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      latestEventId: '$first'
    })
  })

  it('keeps the name of a room when a member joins it', () => {
    const initial = normalizeSlidingSyncRoom(ROOM_ID, makeRoomData())
    const heroes = [{ user_id: '@bob:twake.app', displayname: 'bob' }]

    const joined = normalizeSlidingSyncRoom(ROOM_ID, { heroes }, initial)
    expect(joined.room.name).toBe('General')

    const unnamed = normalizeSlidingSyncRoom(
      ROOM_ID,
      { heroes, required_state: [makeStateEvent('m.room.name', {})] },
      joined
    )
    expect(unnamed.room.name).toBe('bob')
  })

  it('names a conversation after its people and marks the assistant brought in', () => {
    const snapshot = normalizeSlidingSyncRoom(ROOM_ID, {
      heroes: [
        { user_id: '@michel:twake.app', displayname: 'Michel' },
        { user_id: '@bot_me:twake.app', displayname: 'bot_me' }
      ]
    })
    expect(snapshot.room.name).toBe('Michel')
    expect(snapshot.room.hasAssistant).toBe(true)

    const left = normalizeSlidingSyncRoom(
      ROOM_ID,
      { heroes: [{ user_id: '@michel:twake.app', displayname: 'Michel' }] },
      snapshot
    )
    expect(left.room.hasAssistant).toBeUndefined()
  })

  it('marks the assistant once it joined, not while invited nor once gone', () => {
    const michel = { user_id: '@michel:twake.app', displayname: 'Michel' }
    const bot = { user_id: '@bot_me:twake.app', displayname: 'bot_me' }
    const invited = normalizeSlidingSyncRoom(ROOM_ID, {
      heroes: [michel, bot],
      joined_count: 2,
      invited_count: 1
    })
    expect(invited.room.hasAssistant).toBeUndefined()

    const joined = normalizeSlidingSyncRoom(
      ROOM_ID,
      { heroes: [michel, bot], joined_count: 3, invited_count: 0 },
      invited
    )
    expect(joined.room.hasAssistant).toBe(true)

    const gone = normalizeSlidingSyncRoom(
      ROOM_ID,
      { heroes: [michel, bot], joined_count: 1, invited_count: 0 },
      joined
    )
    expect(gone.room.hasAssistant).toBeUndefined()

    const named = normalizeSlidingSyncRoom(
      ROOM_ID,
      { name: 'Projet', joined_count: 2, invited_count: 0 },
      joined
    )
    expect(named.room.hasAssistant).toBeUndefined()
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, {
        name: 'Projet',
        heroes: [michel, bot],
        joined_count: 3
      }).room.hasAssistant
    ).toBeUndefined()
    expect(
      normalizeSlidingSyncRoom(ROOM_ID, { timeline: [] }, joined).room
        .hasAssistant
    ).toBe(true)
  })

  it('marks no assistant in the conversation with the assistant alone', () => {
    const own = normalizeSlidingSyncRoom(ROOM_ID, {
      heroes: [{ user_id: '@bot_me:twake.app', displayname: 'bot_me' }]
    })
    expect(own.room.name).toBe('bot_me')
    expect(own.room.hasAssistant).toBeUndefined()
  })

  it('names a conversation without a bot that announces its commands', () => {
    const snapshot = normalizeSlidingSyncRoom(ROOM_ID, {
      heroes: [
        { user_id: '@michel:twake.app', displayname: 'Michel' },
        { user_id: '@rh:twake.app', displayname: 'RH' }
      ],
      required_state: [
        makeStateEvent(
          'org.matrix.msc4332.commands',
          { commands: [] },
          '@rh:twake.app'
        )
      ]
    })
    expect(snapshot.room.name).toBe('Michel')

    const joined = normalizeSlidingSyncRoom(
      ROOM_ID,
      {
        heroes: [
          { user_id: '@michel:twake.app', displayname: 'Michel' },
          { user_id: '@rh:twake.app', displayname: 'RH' },
          { user_id: '@zoe:twake.app', displayname: 'Zoe' }
        ]
      },
      snapshot
    )
    expect(joined.room.name).toBe('Michel, Zoe')
  })

  it('adds and removes the children of a space', () => {
    const initial = normalizeSlidingSyncRoom(
      SPACE_ID,
      makeRoomData({
        required_state: [
          makeStateEvent('m.room.create', { type: 'm.space' }),
          makeStateEvent('m.space.child', { via: ['twake.app'] }, '!a'),
          makeStateEvent('m.space.child', { via: ['twake.app'] }, '!b')
        ]
      })
    )

    const updated = normalizeSlidingSyncRoom(
      SPACE_ID,
      { required_state: [makeStateEvent('m.space.child', {}, '!a')] },
      initial
    )

    expect(initial.childRoomIds).toEqual(['!a', '!b'])
    expect(updated.childRoomIds).toEqual(['!b'])
    expect(updated.room.isSpace).toBe(true)
  })
})

describe('getSpaceRooms', () => {
  const makeSnapshots = (): Map<string, SlidingSyncRoomSnapshot> => {
    const makeSpace = (
      spaceId: string,
      childRoomIds: string[]
    ): SlidingSyncRoomSnapshot =>
      normalizeSlidingSyncRoom(
        spaceId,
        makeRoomData({
          required_state: [
            makeStateEvent('m.room.create', { type: 'm.space' }),
            ...childRoomIds.map(childRoomId =>
              makeStateEvent(
                'm.space.child',
                { via: ['twake.app'] },
                childRoomId
              )
            )
          ]
        })
      )
    return new Map([
      [SPACE_ID, makeSpace(SPACE_ID, ['!a', '!b', '!unknown'])],
      ['!other', makeSpace('!other', ['!b'])],
      ['!a', normalizeSlidingSyncRoom('!a', makeRoomData())],
      ['!b', normalizeSlidingSyncRoom('!b', makeRoomData())],
      ['!c', normalizeSlidingSyncRoom('!c', makeRoomData())]
    ])
  }

  it('lists the known children of the space with all their parents', () => {
    const rooms = getSpaceRooms(makeSnapshots(), SPACE_ID)

    expect(rooms.map(room => [room.id, room.parentSpaceIds])).toEqual([
      ['!a', [SPACE_ID]],
      ['!b', [SPACE_ID, '!other']]
    ])
  })

  it('lists nothing for a space it does not know', () => {
    expect(getSpaceRooms(makeSnapshots(), '!missing')).toEqual([])
  })
})

describe('getParentSpaceIds', () => {
  const space = normalizeSlidingSyncRoom(
    SPACE_ID,
    makeRoomData({
      required_state: [makeStateEvent('m.room.create', { type: 'm.space' })]
    })
  )
  const room = (parents: string[]): SlidingSyncRoomSnapshot =>
    normalizeSlidingSyncRoom(
      '!new',
      makeRoomData({
        required_state: parents.map(parent =>
          makeStateEvent('m.space.parent', { via: ['twake.app'] }, parent)
        )
      })
    )

  it('takes the space a new room names, before the space lists it', () => {
    const snapshots = new Map([
      [SPACE_ID, space],
      ['!new', room([SPACE_ID])]
    ])
    expect(getParentSpaceIds(snapshots, '!new')).toEqual([SPACE_ID])
  })

  it('ignores a named parent that is not a space of the user', () => {
    const snapshots = new Map([['!new', room(['!elsewhere'])]])
    expect(getParentSpaceIds(snapshots, '!new')).toEqual([])
  })
})
