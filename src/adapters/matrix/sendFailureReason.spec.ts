import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  ConnectionError,
  createClient,
  EventTimeline,
  EventType,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

import { MatrixMessageSender } from './MatrixMessageSender'
import { quietLogger, setSdkErrorSink } from './quietLogger'

// Seen on chat-ng, 2026-11-21: a text message stayed « Not sent » under « The
// server did not accept the request », and nothing told a network cut from a
// refusal. A send that never reached the server says `connection_failed`
// (`errors.connection_failed`: « The server cannot be reached, check your
// connection. »); a refusal of the server stays `request_failed`. Each
// failure reaches the error reporting once, by its codes alone (D40, D723).

const ROOM_ID = '!secretroom:twake.app'
const TEXT = 'see https://example.org/private'
const FILE = {
  name: 'report.pdf',
  mimeType: 'application/pdf',
  data: new Uint8Array(16)
}

interface Homeserver {
  url: string
  close: () => Promise<void>
}

/** A homeserver that refuses every request with 403 `M_FORBIDDEN`. */
async function startRefusingHomeserver(): Promise<Homeserver> {
  const server: Server = createServer((request, response) => {
    request.resume()
    request.on('end', () => {
      response.statusCode = 403
      response.setHeader('Content-Type', 'application/json')
      response.end(
        JSON.stringify({ errcode: 'M_FORBIDDEN', error: 'You are not allowed' })
      )
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    close: () =>
      new Promise<void>(resolve => {
        server.closeAllConnections()
        server.close(() => {
          resolve()
        })
      })
  }
}

/** A server that was there and is gone: nothing listens at its address. */
async function startUnreachableHomeserver(): Promise<Homeserver> {
  const homeserver = await startRefusingHomeserver()
  await homeserver.close()
  return { url: homeserver.url, close: () => Promise.resolve() }
}

/** A sender in a room ready to send, logging as the app does in production. */
function makeSender(homeserver: Homeserver): {
  sender: MatrixMessageSender
  client: ReturnType<typeof createClient>
} {
  const client = createClient({
    baseUrl: homeserver.url,
    userId: '@me:twake.app',
    accessToken: 'syt_token',
    logger: quietLogger
  })
  const room = new Room(ROOM_ID, client, '@me:twake.app')
  room
    .getLiveTimeline()
    .getState(EventTimeline.FORWARDS)
    ?.setStateEvents([
      new MatrixEvent({
        type: EventType.RoomCreate,
        state_key: '',
        sender: '@me:twake.app',
        event_id: '$create',
        room_id: ROOM_ID,
        content: {}
      })
    ])
  client.store.storeRoom(room)
  return { sender: new MatrixMessageSender(client, () => undefined), client }
}

let homeserver: Homeserver
let reports: jest.Mock<undefined, [string, DiagnosticCause?]>

beforeEach(() => {
  for (const level of ['error', 'warn', 'info', 'debug', 'log'] as const) {
    jest.spyOn(console, level).mockImplementation(() => undefined)
  }
  reports = jest.fn<undefined, [string, DiagnosticCause?]>()
  setSdkErrorSink(reports)
})

afterEach(async () => {
  setSdkErrorSink(() => undefined)
  jest.restoreAllMocks()
  await homeserver.close()
})

describe('a message the server could not be reached for', () => {
  it('says the server cannot be reached, and keeps the message to send again', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender } = makeSender(homeserver)

    const result = await sender.saveMessage(ROOM_ID, TEXT)

    expect(result).toEqual({
      ok: false,
      error: 'connection_failed',
      unsentId: expect.any(String) as string
    })
  })

  it('says so again when the retry does not reach the server either', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender } = makeSender(homeserver)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    const unsentId = (sent as { unsentId?: string }).unsentId ?? ''

    expect(await sender.saveResend(ROOM_ID, unsentId)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
  })

  it('says so on a retry that loses the server after a first refusal', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender } = makeSender(homeserver)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    const unsentId = (sent as { unsentId?: string }).unsentId ?? ''
    await homeserver.close()

    expect(await sender.saveResend(ROOM_ID, unsentId)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
  })

  it('says so for a file whose upload never reached the server', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new ConnectionError('fetch failed', new Error('down')))

    expect(await sender.saveAttachment(ROOM_ID, FILE, null, null)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
  })
})

describe('a message the server refuses', () => {
  it('stays request_failed for a 403 M_FORBIDDEN', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender } = makeSender(homeserver)

    expect(await sender.saveMessage(ROOM_ID, TEXT)).toMatchObject({
      ok: false,
      error: 'request_failed'
    })
  })

  it('stays request_failed when the retry is refused too', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender } = makeSender(homeserver)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    const unsentId = (sent as { unsentId?: string }).unsentId ?? ''

    expect(await sender.saveResend(ROOM_ID, unsentId)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })

  it('stays request_failed for a file the server refuses with a 500', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }, 500))

    expect(await sender.saveAttachment(ROOM_ID, FILE, null, null)).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})

describe('a send that fails reaches the error reporting once, by its codes alone', () => {
  const leaked = (): string => JSON.stringify(reports.mock.calls)

  it('reports a message that did not reach the server as a connection error', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender } = makeSender(homeserver)

    await sender.saveMessage(ROOM_ID, TEXT)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errorClass: 'ConnectionError'
    })
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain('example.org')
  })

  it('reports a refused message with its errcode and HTTP status', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender } = makeSender(homeserver)

    await sender.saveMessage(ROOM_ID, TEXT)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errcode: 'M_FORBIDDEN',
      httpStatus: 403,
      errorClass: 'MatrixError'
    })
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain('example.org')
  })

  it('reports a retry that fails, once more', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender } = makeSender(homeserver)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    reports.mockClear()

    await sender.saveResend(
      ROOM_ID,
      (sent as { unsentId?: string }).unsentId ?? ''
    )

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toMatchObject({
      errcode: 'M_FORBIDDEN',
      httpStatus: 403
    })
  })

  it('reports a file whose upload never reached the server', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(
        new ConnectionError('fetch failed', new Error(`down ${ROOM_ID}`))
      )

    await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errorClass: 'ConnectionError'
    })
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain(FILE.name)
  })

  it('reports a file the server refuses with its errcode and HTTP status', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new MatrixError({ errcode: 'M_UNKNOWN' }, 500))

    await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errcode: 'M_UNKNOWN',
      httpStatus: 500,
      errorClass: 'MatrixError'
    })
  })

  it('reports once a file uploaded then refused by the server as an event', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://twake.app/uploaded' })

    const result = await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(result).toMatchObject({ ok: false, error: 'request_failed' })
    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errcode: 'M_FORBIDDEN',
      httpStatus: 403,
      errorClass: 'MatrixError'
    })
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain(FILE.name)
  })

  it('reports once a file uploaded whose event never reached the server', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://twake.app/uploaded' })

    const result = await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(result).toMatchObject({ ok: false, error: 'connection_failed' })
    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({
      errorClass: 'ConnectionError'
    })
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain(FILE.name)
  })

  it('reports nothing for an upload the user cancelled', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest.spyOn(client, 'uploadContent').mockImplementation(async () => {
      await sender.cancelAttachment('upload-1')
      throw new ConnectionError('fetch failed', new Error('aborted'))
    })

    const result = await sender.saveAttachment(
      ROOM_ID,
      FILE,
      null,
      null,
      undefined,
      'upload-1'
    )

    expect(result).toEqual({ ok: false, error: 'cancelled' })
    expect(reports).not.toHaveBeenCalled()
  })
})
