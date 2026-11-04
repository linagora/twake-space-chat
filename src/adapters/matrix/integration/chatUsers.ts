// Users of the stack of e2e/docker, signed in by password, each with the app.
import { createClient } from 'matrix-js-sdk'

import { wait } from '@/adapters/http'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { createChatApp, type ChatApp } from '@/app/createChatApp'

import { buildCreateRoomOptions } from '../MatrixRoomManagement'
import { registerUser } from './registerUser'
import { startMatrixChat, type MatrixChat } from '../startMatrixChat'

const HOMESERVER = 'http://127.0.0.1:8008'
const PASSWORD = 'password'
const POLL_INTERVAL_MS = 500
const POLL_TIMEOUT_MS = 40_000

export interface ChatUser {
  chat: MatrixChat
  app: ChatApp
  /** What this device has read, as the browser keeps it in IndexedDB. */
  searchIndex: InMemorySearchIndex
}

/** Polls until `read` gives a value: the sync brings events with a delay. */
export async function waitFor<T>(
  read: () => Promise<T | null | false | undefined>
): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('Timed out')
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
  }
}

/**
 * A new user signed in on a first device; `options.isNewDevice` signs an
 * existing user in on one more device instead.
 */
export async function startUser(
  username: string,
  options: {
    isNewDevice?: boolean
    /** The user does not prove who they are again (a popup closed). */
    refusesReauthentication?: boolean
    /** How long the user takes to prove who they are (an SSO popup). */
    proofDelayMs?: number
    /** The room on screen when the page starts. */
    openRoomId?: string
  } = {}
): Promise<ChatUser> {
  if (!options.isNewDevice) await registerUser(HOMESERVER, username, PASSWORD)
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: username },
    password: PASSWORD
  })
  const searchIndex = new InMemorySearchIndex()
  const chat = await startMatrixChat(
    {
      homeserverUrl: HOMESERVER,
      userId: response.user_id,
      deviceId: response.device_id,
      accessToken: response.access_token
    },
    {
      useIndexedDB: false,
      searchIndex,
      ...(options.openRoomId && { openRoomId: options.openRoomId }),
      // The test users have a password: it proves who they are again
      reauthenticate: async makeRequest => {
        try {
          await makeRequest(null)
        } catch (error) {
          const session = (error as { data?: { session?: string } }).data
            ?.session
          if (!session || options.refusesReauthentication) throw error
          await wait(options.proofDelayMs ?? 0)
          await makeRequest({
            type: 'm.login.password',
            identifier: { type: 'm.id.user', user: username },
            password: PASSWORD,
            session
          })
        }
      }
    }
  )
  const app = createChatApp({
    chatRepository: chat.repository,
    timelines: chat.timelines,
    messageSender: chat.messageSender,
    notificationRules: chat.notificationRules,
    accountPrefs: chat.accountPrefs,
    roomList: chat.roomList,
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    verification: chat.verification,
    analytics: new InMemoryAnalytics(),
    searchIndex
  })
  return { chat, app, searchIndex }
}

/** A room of `owner` that `member` joined, encrypted or not, ready to send. */
export async function makeSharedRoom(
  owner: ChatUser,
  member: ChatUser,
  isEncrypted: boolean
): Promise<string> {
  const roomId = (
    await owner.chat.client.createRoom({
      // As the app creates rooms (D17): any member may announce a call or
      // the commands of a bot
      ...buildCreateRoomOptions({
        name: isEncrypted ? 'Encrypted' : 'Plain',
        topic: '',
        kind: 'discussion',
        parentSpaceId: null
      }),
      invite: [member.chat.client.getUserId() ?? ''],
      initial_state: isEncrypted
        ? [
            {
              type: 'm.room.encryption',
              state_key: '',
              content: { algorithm: 'm.megolm.v1.aes-sha2' }
            }
          ]
        : []
    })
  ).room_id
  await member.chat.client.joinRoom(roomId)
  // A room appears before its state: wait for what sending depends on
  for (const user of [owner, member]) {
    await waitFor(() =>
      Promise.resolve(
        isEncrypted
          ? user.chat.client.getRoom(roomId)?.hasEncryptionStateEvent()
          : user.chat.client.getRoom(roomId)
      )
    )
  }
  return roomId
}
