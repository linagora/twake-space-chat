import {
  type RoomListChanges,
  type RoomListRow,
  type RoomListVersion
} from '@/application/ports/RoomListFeed'
import { randomId } from '@/domain/randomId'

import { sameJson } from './localEcho'

export interface RoomRowSource {
  roomIds: () => readonly string[]
  accountInputs: () => readonly unknown[]
  roomInputs: () => (roomId: string) => readonly unknown[]
  readRow: () => (roomId: string) => { row: RoomListRow; until: number }
}

interface KeptRow {
  row: RoomListRow
  inputs: readonly unknown[]
  until: number
  revision: number
  isStale: boolean
}

const isSame = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index])

const isCurrent = (
  kept: KeptRow | undefined,
  inputs: readonly unknown[],
  now: number
): boolean =>
  kept !== undefined &&
  !kept.isStale &&
  now < kept.until &&
  isSame(inputs, kept.inputs)

export class RoomRows {
  readonly #source: RoomRowSource
  readonly #kept = new Map<string, KeptRow>()
  readonly #name = randomId()
  #revision = 0
  #accountInputs: readonly unknown[] = []
  #roomIds: readonly string[] = []
  #roomIdsRevision = 0

  constructor(source: RoomRowSource) {
    this.#source = source
  }

  drop(roomId?: string): void {
    const dropped =
      roomId === undefined ? this.#kept.values() : [this.#kept.get(roomId)]
    for (const kept of dropped) if (kept) kept.isStale = true
  }

  fetchChanges(since: RoomListVersion | null): RoomListChanges {
    this.#refresh()
    const from = since?.source === this.#name ? since.revision : 0
    return {
      version: { source: this.#name, revision: this.#revision },
      rows: this.#roomIds.flatMap(roomId => {
        const kept = this.#kept.get(roomId)
        return kept && kept.revision > from ? [kept.row] : []
      }),
      ...(this.#roomIdsRevision > from ? { roomIds: this.#roomIds } : {})
    }
  }

  #refresh(): void {
    const accountInputs = this.#source.accountInputs()
    if (!isSame(accountInputs, this.#accountInputs)) this.drop()
    this.#accountInputs = accountInputs
    const revision = this.#revision + 1
    this.#refreshRoomIds(revision)
    const inputsOf = this.#source.roomInputs()
    let readRow: ReturnType<RoomRowSource['readRow']> | null = null
    const now = Date.now()
    for (const roomId of this.#roomIds) {
      const inputs = inputsOf(roomId)
      if (isCurrent(this.#kept.get(roomId), inputs, now)) continue
      readRow ??= this.#source.readRow()
      this.#keep(roomId, { ...readRow(roomId), inputs, revision })
    }
  }

  #keep(roomId: string, read: Omit<KeptRow, 'isStale'>): void {
    const kept = this.#kept.get(roomId)
    const same = kept && sameJson(kept.row, read.row) ? kept : read
    this.#revision = Math.max(this.#revision, same.revision)
    this.#kept.set(roomId, {
      ...read,
      row: same.row,
      revision: same.revision,
      isStale: false
    })
  }

  #refreshRoomIds(revision: number): void {
    const roomIds = this.#source.roomIds()
    if (this.#roomIdsRevision > 0 && isSame(roomIds, this.#roomIds)) return
    const listed = new Set(roomIds)
    for (const roomId of this.#kept.keys())
      if (!listed.has(roomId)) this.#kept.delete(roomId)
    this.#roomIds = roomIds
    this.#roomIdsRevision = revision
    this.#revision = revision
  }
}
