import { EventType, createClient, type MatrixClient } from 'matrix-js-sdk'

import { MatrixRoomManagement } from './MatrixRoomManagement'
import { makeStateRoom, ME, ROOM_ID } from './testing'

const CONSENT = 'app.twake.chat.assistant_consent'
const REQUEST = 'app.twake.chat.assistant_request'
const ASSISTANT = '@assistant:twake.app'
const NOW = 1_700_000_000_000

function fakeClient(powerLevels: object | null): {
  client: MatrixClient
  send: jest.SpyInstance
  rooms: MatrixRoomManagement
} {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  jest
    .spyOn(client, 'getRoom')
    .mockReturnValue(
      powerLevels === null
        ? null
        : makeStateRoom([
            { type: EventType.RoomPowerLevels, content: powerLevels }
          ])
    )
  const send = jest.spyOn(client, 'sendStateEvent').mockResolvedValue({
    event_id: '$e'
  })
  return { client, send, rooms: new MatrixRoomManagement(client) }
}

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW)
})
afterEach(() => jest.restoreAllMocks())

describe('saveAssistantRequest', () => {
  it('lets every member answer first, then sends the request under the own key', async () => {
    const { send, rooms } = fakeClient({
      users: { [ME]: 100 },
      events: { 'm.room.name': 50 }
    })

    await expect(
      rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, true)
    ).resolves.toEqual({ ok: true })

    expect(send).toHaveBeenNthCalledWith(
      1,
      ROOM_ID,
      EventType.RoomPowerLevels,
      {
        users: { [ME]: 100 },
        events: { 'm.room.name': 50, [CONSENT]: 0 }
      },
      ''
    )
    expect(send).toHaveBeenNthCalledWith(
      2,
      ROOM_ID,
      REQUEST,
      { assistant_id: ASSISTANT, requested: true, ts: NOW },
      ME
    )
  })

  it('leaves the levels alone once everyone may answer', async () => {
    const { send, rooms } = fakeClient({ events: { [CONSENT]: 0 } })

    await rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, true)

    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(ROOM_ID, REQUEST, expect.anything(), ME)
  })

  it('adds the answer right to a room whose levels name no event', async () => {
    const { send, rooms } = fakeClient({})

    await rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, true)

    expect(send).toHaveBeenNthCalledWith(
      1,
      ROOM_ID,
      EventType.RoomPowerLevels,
      { events: { [CONSENT]: 0 } },
      ''
    )
  })

  it('does not touch the levels to take a request back', async () => {
    const { send, rooms } = fakeClient({ users: { [ME]: 100 } })

    await rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, false)

    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(
      ROOM_ID,
      REQUEST,
      { assistant_id: ASSISTANT, requested: false, ts: NOW },
      ME
    )
  })

  it('sends the request of a room not synced yet, without the levels', async () => {
    const { send, rooms } = fakeClient(null)

    await rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, true)

    expect(send).toHaveBeenCalledTimes(1)
  })

  it('says the request failed when the levels are refused', async () => {
    const { send, rooms } = fakeClient({})
    send.mockRejectedValue(new Error('boom'))

    await expect(
      rooms.saveAssistantRequest(ROOM_ID, ASSISTANT, true)
    ).resolves.toEqual({ ok: false, error: 'request_failed' })
    expect(send).toHaveBeenCalledTimes(1)
  })
})
