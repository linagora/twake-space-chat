// A homeserver for the specs of the scheduled messages (#1185): it answers
// `/versions`, takes the delayed `PUT …/send/…` (MSC4140, unstable prefix),
// lists the delayed events and takes their cancel and send. Every request is
// recorded with its query: the delay travels there.
import { createServer } from 'node:http'
import { type AddressInfo } from 'node:net'

import {
  createClient,
  EventTimeline,
  EventType,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from '@/adapters/matrix/MatrixChatRepository'
import { DELAYED_EVENTS_FLAG } from '@/domain/extensions'

export const ROOM_ID = '!room:twake.app'
export const ENCRYPTED_ROOM_ID = '!secret:twake.app'
const ME = '@me:twake.app'
const DELAYED = `/_matrix/client/unstable/${DELAYED_EVENTS_FLAG}/delayed_events`

interface Answer {
  status: number
  body: Record<string, unknown>
}

export interface Recorded {
  method: string
  /** Without the query. */
  path: string
  query: Record<string, string>
  body: Record<string, unknown>
  auth: string | undefined
}

export interface DelayedHomeserver {
  url: string
  requests: Recorded[]
  /** The `PUT …/send/…` received, delayed or not. */
  sends: () => Recorded[]
  /** The `POST …/delayed_events/:id/:action` received, as `id/action`. */
  updates: () => string[]
  close: () => Promise<void>
}

export interface DelayedHomeserverOptions {
  /** The MSC4140 flag in `/versions`; true by default. */
  isSupported?: boolean
  /** The answer to a delayed send; `{ delay_id: 'delay-1' }` by default. */
  send?: Answer
  /** The body of `GET …/delayed_events`. */
  list?: Record<string, unknown>
  /** The answer to a cancel or a send now; 200 `{}` by default. */
  update?: Answer
}

function answerTo(
  request: Recorded,
  options: DelayedHomeserverOptions
): Answer {
  const { method, path } = request
  if (path.endsWith('/versions')) {
    return {
      status: 200,
      body: {
        versions: ['v1.11'],
        unstable_features: {
          [DELAYED_EVENTS_FLAG]: options.isSupported !== false
        }
      }
    }
  }
  if (method === 'PUT' && path.includes('/send/')) {
    if (!(`${DELAYED_EVENTS_FLAG}.delay` in request.query)) {
      return { status: 200, body: { event_id: '$sent' } }
    }
    return options.send ?? { status: 200, body: { delay_id: 'delay-1' } }
  }
  if (method === 'GET' && path === DELAYED) {
    return { status: 200, body: options.list ?? { delayed_events: [] } }
  }
  if (method === 'POST' && path.startsWith(`${DELAYED}/`)) {
    return options.update ?? { status: 200, body: {} }
  }
  return { status: 404, body: { errcode: 'M_UNRECOGNIZED', error: path } }
}

export async function startDelayedHomeserver(
  options: DelayedHomeserverOptions = {}
): Promise<DelayedHomeserver> {
  const requests: Recorded[] = []
  const server = createServer((request, response) => {
    let raw = ''
    request.on('data', (chunk: Buffer) => {
      raw += chunk.toString()
    })
    request.on('end', () => {
      const url = new URL(request.url ?? '/', 'http://localhost')
      const recorded: Recorded = {
        method: request.method ?? 'GET',
        path: decodeURIComponent(url.pathname),
        query: Object.fromEntries(url.searchParams),
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
        auth: request.headers.authorization
      }
      requests.push(recorded)
      const answer = answerTo(recorded, options)
      response.statusCode = answer.status
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify(answer.body))
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    requests,
    sends: () =>
      requests.filter(
        request => request.method === 'PUT' && request.path.includes('/send/')
      ),
    updates: () =>
      requests
        .filter(
          request =>
            request.method === 'POST' && request.path.startsWith(`${DELAYED}/`)
        )
        .map(request => request.path.slice(DELAYED.length + 1)),
    close: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve()
        })
      })
  }
}

const stateEvent = (
  roomId: string,
  type: string,
  content: Record<string, unknown>
): MatrixEvent =>
  new MatrixEvent({
    type,
    state_key: '',
    sender: ME,
    event_id: `$${type}`,
    room_id: roomId,
    content
  })

/** The adapter on that homeserver, in a room in the clear and an encrypted one. */
export function makeDelayedRepository(
  homeserver: DelayedHomeserver,
  options: { isSupervised?: boolean } = {}
): MatrixChatRepository {
  const client = createClient({
    baseUrl: homeserver.url,
    userId: ME,
    accessToken: 'syt_token'
  })
  for (const roomId of [ROOM_ID, ENCRYPTED_ROOM_ID]) {
    const room = new Room(roomId, client, ME)
    room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.setStateEvents([
        stateEvent(roomId, EventType.RoomCreate, {}),
        ...(roomId === ENCRYPTED_ROOM_ID
          ? [
              stateEvent(roomId, EventType.RoomEncryption, {
                algorithm: 'm.megolm.v1.aes-sha2'
              })
            ]
          : [])
      ])
    client.store.storeRoom(room)
  }
  return new MatrixChatRepository(
    client,
    new SlidingSync(homeserver.url, new Map(), {}, client, 30_000),
    undefined,
    options
  )
}
