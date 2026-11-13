// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { EventTimeline } from 'matrix-js-sdk'

import { describeRoomManagementContract } from '@/application/ports/contracts/RoomManagement.contract'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixRoomManagement', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeRoomManagementContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`contract${id}`)
    const other = await startUser(`contractother${id}`)
    users.push(me, other)
    const otherUserId = other.chat.client.getUserId() ?? ''
    return {
      port: me.chat.roomManagement,
      userId: me.chat.client.getUserId() ?? '',
      otherUserId,
      unknownUserId: `@nobody${id}:localhost`,
      otherJoins: async roomId => {
        await waitFor(async () =>
          (await other.chat.roomManagement.fetchInvites()).find(
            invite => invite.roomId === roomId
          )
        )
        await other.chat.roomManagement.saveInviteAnswer(roomId, true)
      },
      otherSpace: async () => {
        const created = await other.chat.roomManagement.saveRoom({
          name: 'Other space',
          topic: '',
          kind: 'space',
          parentSpaceId: null
        })
        if (!created.ok) throw new Error(created.error)
        await other.chat.roomManagement.saveMemberInvite(
          created.roomId,
          me.chat.client.getUserId() ?? ''
        )
        await waitFor(async () =>
          (await me.chat.roomManagement.fetchInvites()).find(
            invite => invite.roomId === created.roomId
          )
        )
        await me.chat.roomManagement.saveInviteAnswer(created.roomId, true)
        return created.roomId
      },
      linkChildOnly: async (spaceId, roomId) => {
        await me.chat.client.sendStateEvent(
          spaceId,
          'm.space.child' as never,
          { via: ['localhost'] } as never,
          roomId
        )
      },
      seenListed: async (spaceId, roomId) => {
        await waitFor(() => {
          const content = me.chat.client
            .getRoom(spaceId)
            ?.getLiveTimeline()
            .getState(EventTimeline.FORWARDS)
            ?.getStateEvents('m.space.child', roomId)
            ?.getContent()
          return Promise.resolve(
            content && Object.keys(content).length > 0 ? true : null
          )
        })
      },
      joinRulesOf: async roomId => {
        const content = (await me.chat.client.getStateEvent(
          roomId,
          'm.room.join_rules',
          ''
        )) as {
          join_rule: string
          allow?: { type: string; room_id?: string }[]
        }
        return {
          joinRule: content.join_rule,
          allowedSpaces: (content.allow ?? [])
            .filter(a => a.type === 'm.room_membership')
            .map(a => a.room_id ?? '')
        }
      },
      setDefaultLevels: async (roomId, { usersDefault, eventsDefault }) => {
        const powerLevels = me.chat.client
          .getRoom(roomId)
          ?.getLiveTimeline()
          .getState(EventTimeline.FORWARDS)
          ?.getStateEvents('m.room.power_levels', '')
          ?.getContent()
        await me.chat.client.sendStateEvent(
          roomId,
          'm.room.power_levels' as never,
          {
            ...powerLevels,
            users_default: usersDefault,
            events_default: eventsDefault
          } as never
        )
      },
      settle: waitFor
    }
  })
})
