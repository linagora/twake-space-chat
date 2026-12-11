import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixDriveSaves } from './MatrixDriveSaves'

// See in Drive (Clément, 2026-12-10): which messages Chat saved to Twake
// Drive is kept in the room account data `app.twake.chat.drive_saves`
// (`{ event_ids }`, newest last, 500 at most), so that the lookup in Drive
// runs only for a room that has some.
const TYPE = 'app.twake.chat.drive_saves'
const ROOM = '!room:twake.app'

function saves(content?: unknown): {
  saves: MatrixDriveSaves
  written: { roomId: string; type: string; content: unknown }[]
} {
  const written: { roomId: string; type: string; content: unknown }[] = []
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  const client = {
    getRoom: (id: string) =>
      id === ROOM
        ? {
            getAccountData: (type: string) =>
              type === TYPE && content !== undefined
                ? { getContent: () => content }
                : undefined
          }
        : null,
    setRoomAccountData: (roomId: string, type: string, body: unknown) => {
      written.push({ roomId, type, content: body })
      return Promise.resolve({})
    }
  } as unknown as MatrixClient
  return { saves: new MatrixDriveSaves(client), written }
}

const ids = (count: number, from = 0): string[] =>
  Array.from({ length: count }, (_unused, i) => `$e${String(i + from)}`)

describe('the messages saved to Drive, as the room account data holds them', () => {
  it('reads none for a room that never saved', async () => {
    expect(await saves().saves.fetchDriveSaves(ROOM)).toEqual([])
  })

  it('reads none for a room this device does not know', async () => {
    expect(
      await saves({ event_ids: ['$a'] }).saves.fetchDriveSaves('!x')
    ).toEqual([])
  })

  it('reads the event ids, oldest first', async () => {
    expect(
      await saves({ event_ids: ['$a', '$b'] }).saves.fetchDriveSaves(ROOM)
    ).toEqual(['$a', '$b'])
  })

  it.each([
    ['no event_ids', {}],
    ['event_ids that is no list', { event_ids: 'x' }],
    ['a content that is no record', 'x']
  ])('reads none from %s', async (_case, content) => {
    expect(await saves(content).saves.fetchDriveSaves(ROOM)).toEqual([])
  })

  it('ignores what is no event id in the list', async () => {
    expect(
      await saves({ event_ids: ['$a', 3, null, '$b'] }).saves.fetchDriveSaves(
        ROOM
      )
    ).toEqual(['$a', '$b'])
  })

  it('writes the first mark in the room account data', async () => {
    const { saves: s, written } = saves()

    await s.markSavedToDrive(ROOM, '$a')

    expect(written).toEqual([
      { roomId: ROOM, type: TYPE, content: { event_ids: ['$a'] } }
    ])
  })

  it('adds the mark after the others, the newest last', async () => {
    const { saves: s, written } = saves({ event_ids: ['$a', '$b'] })

    await s.markSavedToDrive(ROOM, '$c')

    expect(written[0]?.content).toEqual({ event_ids: ['$a', '$b', '$c'] })
  })

  it('keeps one mark for a message saved twice, and makes it the newest', async () => {
    const { saves: s, written } = saves({ event_ids: ['$a', '$b'] })

    await s.markSavedToDrive(ROOM, '$a')

    expect(written[0]?.content).toEqual({ event_ids: ['$b', '$a'] })
  })

  it('keeps 500 marks: the 501st drops the oldest', async () => {
    const { saves: s, written } = saves({ event_ids: ids(500) })

    await s.markSavedToDrive(ROOM, '$new')

    const next = (written[0]?.content as { event_ids: string[] }).event_ids
    expect(next).toHaveLength(500)
    expect(next[0]).toBe('$e1')
    expect(next.at(-1)).toBe('$new')
  })

  it('keeps all 500 when the 500th comes', async () => {
    const { saves: s, written } = saves({ event_ids: ids(499) })

    await s.markSavedToDrive(ROOM, '$new')

    const next = (written[0]?.content as { event_ids: string[] }).event_ids
    expect(next).toHaveLength(500)
    expect(next[0]).toBe('$e0')
  })

  it('cuts a list that was already longer than 500 down to the newest 500', async () => {
    const { saves: s, written } = saves({ event_ids: ids(520) })

    await s.markSavedToDrive(ROOM, '$new')

    const next = (written[0]?.content as { event_ids: string[] }).event_ids
    expect(next).toHaveLength(500)
    expect(next[0]).toBe('$e21')
  })

  it('rejects when the homeserver refuses the write', async () => {
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    const client = {
      getRoom: () => null,
      setRoomAccountData: () => Promise.reject(new Error('M_FORBIDDEN'))
    } as unknown as MatrixClient

    await expect(
      new MatrixDriveSaves(client).markSavedToDrive(ROOM, '$a')
    ).rejects.toThrow('M_FORBIDDEN')
  })
})
