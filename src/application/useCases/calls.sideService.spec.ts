import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { type Room } from '@/domain/room'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeCallControls } from './calls'

/*
 * Need of 2026-12-10 (Clément): Meet announces finished recordings,
 * transcripts and summaries to the twake-chat-side-service, which posts the
 * link as an m.notice in the call thread, as its own appservice account. It
 * posts only in rooms where that account is a member. So when the user
 * STARTS a call in a room, Chat invites that account (`side_service.user_id`
 * of the well-known) unless it is already there (joined or invited).
 *
 * Shape assumed: `makeCallControls` deps gain `sideServiceUserId?: string |
 * null` and `roomManagement?: Pick<RoomManagement, 'fetchMembers' |
 * 'saveMemberInvite'>`. The invite is made for a start, never a join of a
 * call that goes on, never in a voice room (D61), never in an encrypted room
 * (the service posts nothing there), and it never blocks nor delays the call.
 */
const SIDE = '@twake-chat-side:test'

const room = (id: string, kind: Room['kind'], isVoice = false): Room => ({
  ...aRoom({ id, name: id, kind }),
  ...(isVoice && { isVoice })
})

function setup(sideServiceUserId: string | null = SIDE): {
  calls: InMemoryCalls
  roomManagement: InMemoryRoomManagement
  controls: ReturnType<typeof makeCallControls>
} {
  const calls = new InMemoryCalls()
  const roomManagement = new InMemoryRoomManagement()
  const chatRepository = new InMemoryChatRepository({
    rooms: [
      room('!dm', 'direct'),
      room('!team', 'discussion'),
      room('!lounge', 'discussion', true)
    ]
  })
  return {
    calls,
    roomManagement,
    controls: makeCallControls({
      calls,
      callMedia: new InMemoryCallMedia(),
      roomList: chatRepository,
      analytics: new InMemoryAnalytics(),
      roomManagement,
      sideServiceUserId
    })
  }
}

/** The invitation is not waited for: let what the call left running settle. */
const settle = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

describe('starting a call invites the account of the side service', () => {
  it('invites it to the channel where the user starts a call', async () => {
    const { controls, roomManagement } = setup()

    const result = await controls.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )
    await settle()

    expect(result).toEqual({ ok: true })
    expect(roomManagement.invited).toEqual([{ roomId: '!team', userId: SIDE }])
  })

  it('does the same in a direct room that is not encrypted', async () => {
    const { controls, roomManagement } = setup()

    await controls.join('!dm', DEFAULT_CALL_CHOICE, true, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([{ roomId: '!dm', userId: SIDE }])
  })

  it('invites nobody in an encrypted room, where the service posts nothing', async () => {
    const { calls, controls, roomManagement } = setup()
    calls.encryptedRooms.add('!team')

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })

  it('invites nobody when the well-known names no such account', async () => {
    const { controls, roomManagement } = setup(null)

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })

  it('invites nobody when the user joins a call that already goes on', async () => {
    const { calls, controls, roomManagement } = setup()
    calls.members.set('!team', [{ userId: '@bob:t', deviceId: 'D' }])

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })

  it('invites nobody in a voice room (D61)', async () => {
    const { controls, roomManagement } = setup()

    await controls.join('!lounge', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })

  it('does not invite it again when it is already in the room', async () => {
    const { controls, roomManagement } = setup()
    roomManagement.memberJoins('!team', SIDE)

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })

  it('does not invite it again when its invitation is still waiting', async () => {
    const { controls, roomManagement } = setup()
    await roomManagement.saveMemberInvite('!team', SIDE)
    roomManagement.invited.length = 0

    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    await settle()

    expect(roomManagement.invited).toEqual([])
  })
})

describe('the invitation never gets in the way of the call', () => {
  it('a refused invitation (no power to invite) leaves the call started, ringing as usual', async () => {
    const { calls, controls, roomManagement } = setup()
    roomManagement.failWith('forbidden')

    const result = await controls.join(
      '!team',
      DEFAULT_CALL_CHOICE,
      false,
      'pointer'
    )
    await settle()

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toEqual([
      expect.objectContaining({ roomId: '!team', isRinging: true })
    ])
  })

  it('an invitation that never answers does not hold the call', async () => {
    const { controls, roomManagement } = setup()
    jest
      .spyOn(roomManagement, 'saveMemberInvite')
      .mockReturnValue(new Promise(() => undefined))

    await expect(
      controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    ).resolves.toEqual({ ok: true })
  })

  it('a member list that never answers does not hold the call', async () => {
    const { controls, roomManagement } = setup()
    jest
      .spyOn(roomManagement, 'fetchMembers')
      .mockReturnValue(new Promise(() => undefined))

    await expect(
      controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    ).resolves.toEqual({ ok: true })
  })

  it('a member list that fails does not fail the call', async () => {
    const { controls, roomManagement } = setup()
    jest
      .spyOn(roomManagement, 'fetchMembers')
      .mockRejectedValue(new Error('members unavailable'))

    await expect(
      controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')
    ).resolves.toEqual({ ok: true })
    await settle()
  })
})
