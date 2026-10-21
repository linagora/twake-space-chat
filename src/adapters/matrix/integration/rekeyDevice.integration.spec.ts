// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// An old clear crypto store moves to a new device (DECISION.md D218).
import 'fake-indexeddb/auto'
import { createClient } from 'matrix-js-sdk'

import { registerUser } from './registerUser'
import { type MatrixCredentials } from '../matrixLogin'
import { abandonDevice, rekeyDevice } from '../rekeyDevice'
import {
  cryptoDatabasePrefix,
  DEVICE_KEYS_DIVERGED,
  startMatrixChat
} from '../startMatrixChat'
import { cryptoStoreExists } from '../storeKey'

const HOMESERVER = 'http://127.0.0.1:8008'
const PASSWORD = 'password'
const RUN = String(Date.now())

/** The client checks the key backup at start: stopped too soon, it throws. */
const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 2_000))

async function signIn(user: string): Promise<MatrixCredentials> {
  const response = await createClient({ baseUrl: HOMESERVER }).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password: PASSWORD
  })
  return {
    homeserverUrl: HOMESERVER,
    userId: response.user_id,
    deviceId: response.device_id,
    accessToken: response.access_token
  }
}

/** A device with an old clear store on disk, with or without a key backup. */
async function oldDevice(
  user: string,
  withBackup: boolean
): Promise<MatrixCredentials> {
  await registerUser(HOMESERVER, user, PASSWORD)
  const credentials = await signIn(user)
  const chat = await startMatrixChat(credentials, {
    reauthenticate: async makeRequest => {
      await makeRequest({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user },
        password: PASSWORD
      })
    }
  })
  if (withBackup) {
    await chat.client.getCrypto()?.resetKeyBackup()
  }
  await settle()
  chat.stop()
  return credentials
}

const isTokenAlive = (credentials: MatrixCredentials): Promise<boolean> =>
  createClient({
    baseUrl: HOMESERVER,
    accessToken: credentials.accessToken
  })
    .whoami()
    .then(() => true)
    .catch(() => false)

describe('moving an old clear keys store to a new device', () => {
  it('signs the device out and deletes the store once the key backup is up to date', async () => {
    const credentials = await oldDevice(`rekey${RUN}`, true)
    const prefix = cryptoDatabasePrefix(credentials)
    expect(await cryptoStoreExists(prefix)).toBe(true)

    expect(await rekeyDevice(credentials, 20_000)).toBe(true)

    expect(await isTokenAlive(credentials)).toBe(false)
    expect(await cryptoStoreExists(prefix)).toBe(false)
  })

  it('touches nothing when there is no key backup: the old store stays', async () => {
    const credentials = await oldDevice(`nobackup${RUN}`, false)

    expect(await rekeyDevice(credentials, 3_000)).toBe(false)

    expect(await isTokenAlive(credentials)).toBe(true)
    expect(await cryptoStoreExists(cryptoDatabasePrefix(credentials))).toBe(
      true
    )
    // The old store opens again as it was, without a key
    const again = await startMatrixChat(credentials)
    await settle()
    again.stop()
  })

  it('abandons a device whose key is lost: signed out, stores deleted', async () => {
    const credentials = await oldDevice(`lost${RUN}`, false)
    const items = new Map<string, unknown>()
    const vault = {
      get: (key: string) => Promise.resolve(items.get(key)),
      set: (key: string, value: unknown) => {
        items.set(key, value)
        return Promise.resolve()
      },
      delete: (key: string) => {
        items.delete(key)
        return Promise.resolve()
      }
    }

    await abandonDevice(vault, credentials)

    expect(await isTokenAlive(credentials)).toBe(false)
    expect(await cryptoStoreExists(cryptoDatabasePrefix(credentials))).toBe(
      false
    )
  })

  it('refuses to start a store that is not the one the server knows for the device', async () => {
    await registerUser(HOMESERVER, `diverged${RUN}`, PASSWORD)
    const credentials = await signIn(`diverged${RUN}`)
    // The keys of the device on the server come from a store since lost
    const first = await startMatrixChat(credentials, { useIndexedDB: false })
    await settle()
    first.stop()

    await expect(
      startMatrixChat(credentials, { useIndexedDB: false })
    ).rejects.toThrow(DEVICE_KEYS_DIVERGED)
  })
})
