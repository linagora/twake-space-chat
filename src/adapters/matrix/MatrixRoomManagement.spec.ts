import {
  type ICreateRoomStateEvent,
  MatrixError,
  createClient
} from 'matrix-js-sdk'

import {
  buildCreateRoomOptions,
  MatrixRoomManagement
} from './MatrixRoomManagement'

/** The state events of a new room; the SDK types them loosely. */
const stateOf = (
  options: ReturnType<typeof buildCreateRoomOptions>
): ICreateRoomStateEvent[] => options.initial_state ?? []

const ENCRYPTED = { type: 'm.room.encryption' }

describe('buildCreateRoomOptions (DECISION.md D17, as Element)', () => {
  it('encrypts a channel, restricted to the members of its space', () => {
    const options = buildCreateRoomOptions({
      name: 'Dev',
      topic: '',
      kind: 'discussion',
      parentSpaceId: '!space:twake.app'
    })

    expect(stateOf(options).map(event => event.type)).toEqual([
      'm.room.encryption',
      'm.space.parent',
      'm.room.join_rules'
    ])
    expect(stateOf(options)[2]?.content).toMatchObject({
      join_rule: 'restricted'
    })
    expect(String(options.preset)).toBe('private_chat')
  })

  it('encrypts a channel outside a space, by invitation only', () => {
    const options = buildCreateRoomOptions({
      name: 'Dev',
      topic: 'Talk',
      kind: 'broadcast',
      parentSpaceId: null
    })

    expect(stateOf(options)).toEqual([expect.objectContaining(ENCRYPTED)])
    expect(options.topic).toBe('Talk')
    const levels = options.power_level_content_override as {
      events_default?: number
      events?: Record<string, number>
    }
    expect(levels.events_default).toBe(50)
    // A bot invited later may announce its commands (MSC4332)
    expect(levels.events?.['org.matrix.msc4332.commands']).toBe(0)
  })

  it('does not encrypt a space: it holds channels, not a conversation', () => {
    const options = buildCreateRoomOptions({
      name: 'Team',
      topic: '',
      kind: 'space',
      parentSpaceId: null
    })

    expect(options.creation_content).toEqual({ type: 'm.space' })
    expect(stateOf(options)).toEqual([])
  })
})

describe('MatrixRoomManagement.saveRoom in a space', () => {
  const forbidden = new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
  const client = (
    sendStateEvent: () => Promise<unknown>
  ): {
    leave: jest.SpyInstance
    forget: jest.SpyInstance
    rooms: MatrixRoomManagement
  } => {
    const fake = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:twake.app'
    })
    jest
      .spyOn(fake, 'createRoom')
      .mockResolvedValue({ room_id: '!new:twake.app' })
    jest
      .spyOn(fake, 'sendStateEvent')
      .mockImplementation(sendStateEvent as never)
    const leave = jest.spyOn(fake, 'leave').mockResolvedValue({})
    const forget = jest.spyOn(fake, 'forget').mockResolvedValue({})
    return { leave, forget, rooms: new MatrixRoomManagement(fake) }
  }
  const room = {
    name: 'Dev',
    topic: '',
    kind: 'discussion' as const,
    parentSpaceId: '!space:twake.app'
  }

  it('leaves and forgets the new room when the space refuses it', async () => {
    const { leave, forget, rooms } = client(() => Promise.reject(forbidden))

    await expect(rooms.saveRoom(room)).resolves.toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(leave).toHaveBeenCalledWith('!new:twake.app')
    expect(forget).toHaveBeenCalledWith('!new:twake.app')
  })

  it('keeps the room once the space lists it', async () => {
    const { leave, rooms } = client(() => Promise.resolve({}))

    await expect(rooms.saveRoom(room)).resolves.toEqual({
      ok: true,
      roomId: '!new:twake.app'
    })
    expect(leave).not.toHaveBeenCalled()
  })
})
