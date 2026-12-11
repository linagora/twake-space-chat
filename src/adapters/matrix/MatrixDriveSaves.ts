import { type MatrixClient } from 'matrix-js-sdk'

import { type DriveSaves } from '@/application/ports/DriveSaves'
import { DRIVE_SAVES_TYPE } from '@/domain/extensions'

const MAX_MARKS = 500

/** The messages saved to Twake Drive, in the account data of their room (D904). */
export class MatrixDriveSaves implements DriveSaves {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  fetchDriveSaves(roomId: string): Promise<string[]> {
    return Promise.resolve(this.#read(roomId))
  }

  async markSavedToDrive(roomId: string, eventId: string): Promise<void> {
    const ids = [...this.#read(roomId).filter(id => id !== eventId), eventId]
    await this.#client.setRoomAccountData(roomId, DRIVE_SAVES_TYPE, {
      event_ids: ids.slice(-MAX_MARKS)
    })
  }

  #read(roomId: string): string[] {
    const content: unknown = this.#client
      .getRoom(roomId)
      ?.getAccountData(DRIVE_SAVES_TYPE)
      ?.getContent()
    const ids = (content as { event_ids?: unknown } | null)?.event_ids
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string')
      : []
  }
}
