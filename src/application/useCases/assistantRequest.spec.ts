import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeAnswerAssistantRequest, makeRemoveAssistant } from './assistant'

const ROOM = '!dm:localhost'
const BOT = '@bot_alice:localhost'

function member(userId: string, isInvited = false): RoomMemberDetail {
  return {
    userId,
    name: userId,
    avatarUrl: null,
    powerLevel: 100,
    role: 'admin',
    isInvited,
    isBot: false,
    isReadOnly: false,
    isCreator: false,
    isOwner: false
  }
}

function setup(): {
  roomManagement: InMemoryRoomManagement
  answer: ReturnType<typeof makeAnswerAssistantRequest>
  remove: ReturnType<typeof makeRemoveAssistant>
} {
  const analytics = new InMemoryAnalytics()
  const roomManagement = new InMemoryRoomManagement()
  return {
    roomManagement,
    answer: makeAnswerAssistantRequest({ roomManagement, analytics }),
    remove: makeRemoveAssistant({ roomManagement, analytics })
  }
}

describe('the answer to a request for an assistant (D132)', () => {
  it('records a yes and invites no one', async () => {
    const { roomManagement, answer } = setup()
    expect((await answer(ROOM, BOT, true, 'pointer')).ok).toBe(true)
    expect(roomManagement.assistantAnswers).toEqual([
      { roomId: ROOM, assistantId: BOT, accepted: true }
    ])
    expect(roomManagement.removed).toEqual([])
  })

  it('withdraws an invitation already sent on a no', async () => {
    const { roomManagement, answer } = setup()
    roomManagement.members.set(ROOM, [
      member('@bob:localhost'),
      member(BOT, true)
    ])
    await answer(ROOM, BOT, false, 'pointer')
    expect(roomManagement.removed).toEqual([{ roomId: ROOM, userId: BOT }])
  })

  it('records a no and withdraws the invitation when the full member list cannot be read (#1361)', async () => {
    const { roomManagement, answer } = setup()
    roomManagement.members.set(ROOM, [member(BOT, true)])
    roomManagement.membersUnreadable.add(ROOM)

    expect(await answer(ROOM, BOT, false, 'pointer')).toEqual({ ok: true })
    expect(roomManagement.assistantAnswers).toEqual([
      { roomId: ROOM, assistantId: BOT, accepted: false }
    ])
    expect(roomManagement.removed).toEqual([{ roomId: ROOM, userId: BOT }])
  })
})

describe('removing the assistant (D132)', () => {
  it('withdraws the request of its owner, refuses for the other member', async () => {
    const { roomManagement, remove } = setup()
    roomManagement.members.set(ROOM, [member('@bob:localhost'), member(BOT)])
    await remove(ROOM, BOT, true, 'pointer')
    await remove(ROOM, BOT, false, 'pointer')
    expect(roomManagement.assistantRequests).toEqual([
      { roomId: ROOM, assistantId: BOT, requested: false }
    ])
    expect(roomManagement.assistantAnswers).toEqual([
      { roomId: ROOM, assistantId: BOT, accepted: false }
    ])
    // The first removal took the assistant out: the second finds no one
    expect(roomManagement.removed).toHaveLength(1)
  })

  it('cancels a pending request without taking out a member that is not there', async () => {
    const { roomManagement, remove } = setup()
    roomManagement.members.set(ROOM, [member('@bob:localhost')])
    expect((await remove(ROOM, BOT, true, 'pointer')).ok).toBe(true)
    expect(roomManagement.assistantRequests).toEqual([
      { roomId: ROOM, assistantId: BOT, requested: false }
    ])
    expect(roomManagement.removed).toEqual([])
  })

  it('takes the assistant out when the full member list cannot be read (#1361)', async () => {
    const { roomManagement, remove } = setup()
    roomManagement.members.set(ROOM, [member(BOT)])
    roomManagement.membersUnreadable.add(ROOM)

    expect(await remove(ROOM, BOT, true, 'pointer')).toEqual({ ok: true })
    expect(roomManagement.assistantRequests).toEqual([
      { roomId: ROOM, assistantId: BOT, requested: false }
    ])
    expect(roomManagement.removed).toEqual([{ roomId: ROOM, userId: BOT }])
  })
})
