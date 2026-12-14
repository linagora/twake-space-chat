import { createServer, type Server } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  ConnectionError,
  createClient,
  EventTimeline,
  EventType,
  HTTPError,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { type DiagnosticCause } from '@/application/ports/Diagnostics'

import { MatrixMessageSender } from './MatrixMessageSender'
import { quietLogger, setSdkErrorSink, setSdkWarnSink } from './quietLogger'

// Seen on chat-ng, 2026-11-21: a text message stayed « Not sent » under « The
// server did not accept the request », and nothing told a network cut from a
// refusal. A send that never reached the server says `connection_failed`
// (`errors.connection_failed`: « The server cannot be reached, check your
// connection. »); a refusal of the server stays `request_failed`. Each
// failure reaches the error reporting once, by its codes alone (D40, D723).
//
// Root cause, same day: the browser had wiped every IndexedDB of the app under
// the running shared worker, so the crypto threw on each call and the SDK,
// which asks it `isEncryptionEnabledInRoom` before a send in a room without
// encryption, never reached the server. That is no refusal: the send says
// `local_failure` (« This browser could not send the message. Reload the
// page. ») and its report names the class of the error, never its message.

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

/** The crypto store is gone under the client: every call of the crypto throws. */
function breakCrypto(
  client: ReturnType<typeof createClient>,
  error: Error = new Error(`the store of ${ROOM_ID} is closed`)
): void {
  Object.assign(client, {
    cryptoBackend: {
      isEncryptionEnabledInRoom: () => Promise.reject(error)
    }
  })
}

/** The local timeout of the SDK: it aborts a request the server left unanswered. */
const timedOut = (): Error =>
  new DOMException('The operation was aborted', 'AbortError')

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

describe('a message this browser could not send', () => {
  it('says the browser failed, not the server, and keeps the message to send again', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)

    const result = await sender.saveMessage(ROOM_ID, TEXT)

    expect(result).toEqual({
      ok: false,
      error: 'local_failure',
      unsentId: expect.any(String) as string
    })
  })

  it('says so again when the retry fails in the browser too', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    const unsentId = (sent as { unsentId?: string }).unsentId ?? ''

    expect(await sender.saveResend(ROOM_ID, unsentId)).toEqual({
      ok: false,
      error: 'local_failure'
    })
  })

  it('says so for a file uploaded whose message the browser could not send', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)
    jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://twake.app/uploaded' })

    expect(await sender.saveAttachment(ROOM_ID, FILE, null, null)).toEqual({
      ok: false,
      error: 'local_failure'
    })
  })

  it('says so for a file whose upload failed in the browser', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new TypeError('not a blob'))

    expect(await sender.saveAttachment(ROOM_ID, FILE, null, null)).toEqual({
      ok: false,
      error: 'local_failure'
    })
  })
})

describe('a message the server left unanswered until the timeout', () => {
  it('says the server cannot be reached', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender } = makeSender(homeserver)
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(timedOut())

    expect(await sender.saveMessage(ROOM_ID, TEXT)).toMatchObject({
      ok: false,
      error: 'connection_failed'
    })
  })

  it('says so for a file whose upload timed out, which nobody cancelled', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest.spyOn(client, 'uploadContent').mockRejectedValue(timedOut())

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

  it('stays request_failed for a file a proxy refuses with a bare 502, no Matrix code', async () => {
    homeserver = await startRefusingHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new HTTPError('502 Bad Gateway', 502))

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
      errorClass: 'MatrixError',
      eventType: 'm.room.message'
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

  // Narrows « Error reporting » of D776: a file lost to the network is a
  // warning, as for the worker methods (#1689), no Sentry issue.
  it.each([
    [
      'a connection error',
      () => new ConnectionError('fetch failed', new Error(`down ${ROOM_ID}`))
    ],
    ['an abort', () => timedOut()]
  ])(
    'does not report a file whose upload was lost to the network (%s)',
    async (_name, makeError) => {
      homeserver = await startUnreachableHomeserver()
      const { sender, client } = makeSender(homeserver)
      const warnings = jest.fn<undefined, [string]>()
      setSdkWarnSink(warnings)
      jest.spyOn(client, 'uploadContent').mockRejectedValue(makeError())

      const result = await sender.saveAttachment(ROOM_ID, FILE, null, null)

      setSdkWarnSink(() => undefined)
      expect(result).toEqual({ ok: false, error: 'connection_failed' })
      expect(reports).not.toHaveBeenCalled()
      expect(JSON.stringify(warnings.mock.calls)).not.toContain(ROOM_ID)
      expect(JSON.stringify(warnings.mock.calls)).not.toContain(FILE.name)
    }
  )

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
      errorClass: 'MatrixError',
      eventType: 'm.room.message'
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

  it('reports a message this browser could not send by the class of its error', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)

    await sender.saveMessage(ROOM_ID, TEXT)

    expect(reports.mock.calls).toEqual([
      ['Error sending event', { errorClass: 'Error' }]
    ])
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain('example.org')
  })

  // The name the error carries, never the one of its class: the build
  // minifies class names
  class StoreClosed extends Error {}

  it.each([
    ['TypeError', new TypeError(`no store for ${ROOM_ID}`)],
    [
      'InvalidStateError',
      new DOMException(`closed under ${ROOM_ID}`, 'InvalidStateError')
    ],
    ['Error', new StoreClosed(`closed under ${ROOM_ID}`)]
  ])(
    'reports it as %s when that is the name of the error',
    async (name, error) => {
      homeserver = await startUnreachableHomeserver()
      const { sender, client } = makeSender(homeserver)
      breakCrypto(client, error)

      await sender.saveMessage(ROOM_ID, TEXT)

      expect(reports.mock.calls).toEqual([
        ['Error sending event', { errorClass: name }]
      ])
      expect(leaked()).not.toContain(ROOM_ID)
    }
  )

  it('never reports a name that is no identifier: it could hold a room id', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    const error = new Error('closed')
    error.name = `closed under ${ROOM_ID}`
    breakCrypto(client, error)

    await sender.saveMessage(ROOM_ID, TEXT)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[0]).toBe('Error sending event')
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain('closed under')
  })

  it('reports a retry that fails in the browser, once more', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    reports.mockClear()

    await sender.saveResend(
      ROOM_ID,
      (sent as { unsentId?: string }).unsentId ?? ''
    )

    expect(reports.mock.calls).toEqual([
      ['Error sending event', { errorClass: 'Error' }]
    ])
  })

  it('reports once a file uploaded whose message the browser could not send', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client)
    jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://twake.app/uploaded' })

    await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(reports.mock.calls).toEqual([
      ['Error sending event', { errorClass: 'Error' }]
    ])
    expect(leaked()).not.toContain(ROOM_ID)
    expect(leaked()).not.toContain(FILE.name)
  })

  it('reports a file whose upload failed in the browser by the class of its error', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    jest
      .spyOn(client, 'uploadContent')
      .mockRejectedValue(new TypeError(`no blob for ${FILE.name}`))

    await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(reports).toHaveBeenCalledTimes(1)
    expect(reports.mock.calls[0]?.[1]).toEqual({ errorClass: 'TypeError' })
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

// chat-ng, 2026-11-21, evening: the browser closed the IndexedDB of the app
// under the running shared worker. Every send failed until a reload, in a
// room in the clear too, and the error reporting got the class `Error` alone:
// nothing told this failure from any other. The Rust crypto turns the
// DOMException into a plain Error, so only its message says it (measured on
// Chrome 156, in a page and in a shared worker). The report names the cause,
// `KeysStoreClosed`; the message itself never leaves.
describe('a send that fails because the browser closed the keys store', () => {
  const leaked = (): string => JSON.stringify(reports.mock.calls)
  const storeClosed = (): Error =>
    new Error(
      "DomException InvalidStateError (11): Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing."
    )
  const NAMED = [['Error sending event', { errorClass: 'KeysStoreClosed' }]]

  it('reports a message by that cause, once, and still says this browser failed', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client, storeClosed())

    const result = await sender.saveMessage(ROOM_ID, TEXT)

    expect(result).toMatchObject({ ok: false, error: 'local_failure' })
    expect(reports.mock.calls).toEqual(NAMED)
    expect(leaked()).not.toMatch(/database connection|IDBDatabase|transaction/)
  })

  it('reports the retry of that message by that cause, once more', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client, storeClosed())
    const sent = await sender.saveMessage(ROOM_ID, TEXT)
    reports.mockClear()

    const result = await sender.saveResend(
      ROOM_ID,
      (sent as { unsentId?: string }).unsentId ?? ''
    )

    expect(result).toEqual({ ok: false, error: 'local_failure' })
    expect(reports.mock.calls).toEqual(NAMED)
  })

  it('reports a file uploaded whose message could not leave by that cause, once', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client, storeClosed())
    jest
      .spyOn(client, 'uploadContent')
      .mockResolvedValue({ content_uri: 'mxc://twake.app/uploaded' })

    const result = await sender.saveAttachment(ROOM_ID, FILE, null, null)

    expect(result).toEqual({ ok: false, error: 'local_failure' })
    expect(reports.mock.calls).toEqual(NAMED)
    expect(leaked()).not.toMatch(/database connection|IDBDatabase|transaction/)
    expect(leaked()).not.toContain(FILE.name)
  })

  it('reports a second message sent behind the first one too: nothing blocks it', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client, storeClosed())
    await sender.saveMessage(ROOM_ID, TEXT)
    reports.mockClear()

    const result = await sender.saveMessage(ROOM_ID, 'a second message')

    expect(result).toMatchObject({ ok: false, error: 'local_failure' })
    expect(reports.mock.calls).toEqual(NAMED)
  })

  it('keeps the class of a plain error that says something else', async () => {
    homeserver = await startUnreachableHomeserver()
    const { sender, client } = makeSender(homeserver)
    breakCrypto(client, new Error('the connection to the server is closing'))

    await sender.saveMessage(ROOM_ID, TEXT)

    expect(reports.mock.calls).toEqual([
      ['Error sending event', { errorClass: 'Error' }]
    ])
  })
})
