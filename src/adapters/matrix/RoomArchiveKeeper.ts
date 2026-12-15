import {
  KnownMembership,
  RoomEvent,
  type MatrixClient,
  type Room
} from 'matrix-js-sdk'

import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { ignoreExpected } from '@/domain/expected'
import { ARCHIVE_TYPE } from '@/domain/extensions'
import { type Result } from '@/domain/result'
import {
  readArchive,
  withArchived,
  type ArchivedRoom
} from '@/domain/roomArchive'

import { readRoomAvatar } from './readMessages'
import { readDirectRooms } from './roomFlags'
import { attempt } from './roomManagementSupport'

const LEFT_NOW = [KnownMembership.Leave, KnownMembership.Ban] as string[]

function nameOf(room: Room, userId: string | undefined): string | null {
  return userId ? (room.getMember(userId)?.name ?? userId) : null
}

/** Who banned the user and why, from their own membership event. */
function readBan(room: Room, userId: string): NonNullable<ArchivedRoom['ban']> {
  const event = room.getMember(userId)?.events.member
  const content = event?.getContent()
  if (content?.membership !== (KnownMembership.Ban as string)) {
    return { by: null, reason: null }
  }
  const sender = event?.getSender()
  const reason: unknown = content.reason
  return {
    by: nameOf(room, sender),
    reason: typeof reason === 'string' && reason ? reason : null
  }
}

/**
 * The rooms the user left, kicked from or was banned from, kept in the
 * account data so that they can be read again.
 */
export class RoomArchiveKeeper {
  readonly #client: MatrixClient
  /** One change at a time: each reads the list the last one wrote. */
  #queue: Promise<unknown> = Promise.resolve()

  constructor(client: MatrixClient) {
    this.#client = client
    // Kicked or banned: the sync reports it, the app did not leave
    client.on(RoomEvent.MyMembership, (room, membership, previous) => {
      if (
        previous === (KnownMembership.Join as string) &&
        LEFT_NOW.includes(membership)
      ) {
        void this.#archive(room.roomId, {
          ...this.describe(room),
          ...(membership === (KnownMembership.Ban as string)
            ? { ban: this.#banOf(room) }
            : {})
        })
      }
    })
  }

  #banOf(room: Room): NonNullable<ArchivedRoom['ban']> {
    return readBan(room, this.#client.getUserId() ?? '')
  }

  describe(room: Room): Omit<ArchivedRoom, 'roomId'> {
    return {
      name: room.name,
      isDirect: Object.values(readDirectRooms(this.#client)).some(ids =>
        ids.includes(room.roomId)
      ),
      leftAt: Date.now(),
      avatarUrl: readRoomAvatar(room)
    }
  }

  #archive(
    roomId: string,
    room: Omit<ArchivedRoom, 'roomId'> | null
  ): Promise<boolean> {
    const done = this.#queue.then(async () => {
      try {
        const rooms = readArchive(this.#read())
        await this.#client.setAccountData(ARCHIVE_TYPE, {
          rooms: withArchived(rooms, roomId, room)
        })
        return true
      } catch (error) {
        ignoreExpected(
          error,
          'the archive is a convenience, never fail a leave over it'
        )
        return false
      }
    })
    this.#queue = done
    return done
  }

  #read(): unknown {
    return this.#client.getAccountData(ARCHIVE_TYPE)?.getContent()
  }

  list(): readonly ArchivedRoom[] {
    return readArchive(this.#read())
  }

  async forget(roomId: string): Promise<Result<RoomManagementError>> {
    const result = await attempt(() => this.#client.forget(roomId))
    // Not found: forgotten elsewhere, the row goes all the same
    if (!result.ok && result.error !== 'not_found') return result
    // A row that stays would look like a forget that did nothing
    return (await this.#archive(roomId, null))
      ? { ok: true }
      : { ok: false, error: 'request_failed' }
  }

  async leave(roomId: string): Promise<Result<RoomManagementError>> {
    const room = this.#client.getRoom(roomId)
    const described = room ? this.describe(room) : null
    const result = await attempt(() => this.#client.leave(roomId))
    if (result.ok && described) await this.#archive(roomId, described)
    return result
  }

  /** Back in: no longer archived (a no-op when it never was). */
  async dropAfterJoin(roomIdOrAlias: string): Promise<void> {
    if (this.list().length > 0) await this.#archive(roomIdOrAlias, null)
  }
}
