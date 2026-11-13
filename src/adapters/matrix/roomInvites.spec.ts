import {
  EventType,
  createClient,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeStateRoom, ME } from './testing'

const clientWith = (...rooms: Room[]): MatrixClient => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest.spyOn(client, 'getRooms').mockReturnValue(rooms)
  return client
}

/** A room the user is invited to by `inviter`. */
const invitedBy = (
  inviter: string | null,
  extra: { name?: string; isDirect?: boolean; isSpace?: boolean } = {}
): Room => {
  const room = makeStateRoom([
    ...(extra.isSpace
      ? [{ type: EventType.RoomCreate, content: { type: 'm.space' } }]
      : []),
    ...(extra.name
      ? [{ type: EventType.RoomName, content: { name: extra.name } }]
      : []),
    ...(inviter
      ? [
          {
            type: EventType.RoomMember,
            stateKey: ME,
            sender: inviter,
            content: {
              membership: 'invite',
              ...(extra.isDirect ? { is_direct: true } : {})
            }
          }
        ]
      : [])
  ])
  room.updateMyMembership('invite')
  return room
}

describe('fetchInvites', () => {
  it('lists nothing when the user has no invitation', async () => {
    const joined = makeStateRoom([])
    joined.updateMyMembership('join')

    await expect(
      new MatrixRoomManagement(clientWith(joined)).fetchInvites()
    ).resolves.toEqual([])
  })

  it('tells who invited to what: a group, a space or a direct room', async () => {
    const group = invitedBy('@alice:twake.app', { name: 'Design' })
    const direct = invitedBy('@bob:twake.app', { isDirect: true })
    const space = invitedBy('@alice:twake.app', { isSpace: true })

    const invites = await new MatrixRoomManagement(
      clientWith(group, direct, space)
    ).fetchInvites()

    expect(invites).toEqual([
      expect.objectContaining({
        name: 'Design',
        inviterId: '@alice:twake.app',
        isExternal: false,
        isSpace: false,
        isDirect: false,
        isIgnored: false
      }),
      expect.objectContaining({
        inviterId: '@bob:twake.app',
        isDirect: true,
        isSpace: false
      }),
      expect.objectContaining({ isSpace: true, isDirect: false })
    ])
  })

  it('marks an inviter of another server as external', async () => {
    const [invite] = await new MatrixRoomManagement(
      clientWith(invitedBy('@carol:other.org'))
    ).fetchInvites()

    expect(invite).toMatchObject({
      inviterId: '@carol:other.org',
      isExternal: true
    })
  })

  it('marks an inviter the user ignores', async () => {
    const client = clientWith(invitedBy('@spam:twake.app'))
    jest
      .spyOn(client, 'isUserIgnored')
      .mockImplementation(id => id === '@spam:twake.app')

    const [invite] = await new MatrixRoomManagement(client).fetchInvites()

    expect(invite?.isIgnored).toBe(true)
  })

  it('reads an unknown inviter as external, and not ignored', async () => {
    const [invite] = await new MatrixRoomManagement(
      clientWith(invitedBy(null))
    ).fetchInvites()

    expect(invite).toMatchObject({
      inviterId: null,
      isExternal: true,
      isIgnored: false,
      isDirect: false
    })
  })
})
