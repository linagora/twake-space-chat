// The keys of the device rest sealed in IndexedDB (DECISION.md D218): the
// Rust crypto store opens with a key kept beside the session, so that a copy
// of the database files shows no identity key. Still, a reload opens it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** What the databases of the page hold, as a copy of the files would show. */
interface Disk {
  cryptoDatabases: string[]
  /** Every value of the crypto stores, as text. */
  cryptoText: string
  /** The session vault has a wrapped key for the device, and no raw one. */
  hasWrappedStoreKey: boolean
}

test('the crypto store holds no identity key in clear, and a reload opens it', async ({
  app,
  browser,
  screen
}) => {
  const name = `At rest ${String(Date.now())}`
  const roomId = await createRoom(name, 'Keys, please', [], {
    encrypted: true
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: text })

  await input.fill('Before the reload')
  await screen.getByTestId('composer-send').click()
  await expect(message('Before the reload')).toHaveCount(1)
  await expect(
    message('Before the reload').getByTestId('message-sending')
  ).toHaveCount(0)
  expect(await bobReadsLastContent(roomId)).toHaveProperty('ciphertext')

  const disk = await browser.evaluate(async (): Promise<Disk> => {
    const open = (dbName: string): Promise<IDBDatabase> =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName)
        request.onsuccess = () => {
          resolve(request.result)
        }
        request.onerror = () => {
          reject(request.error ?? new Error('cannot open'))
        }
      })
    const rows = (db: IDBDatabase, store: string): Promise<unknown[]> =>
      new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => {
          resolve(request.result)
        }
        request.onerror = () => {
          reject(request.error ?? new Error('cannot read'))
        }
      })
    // The store keeps its records as base64 of JSON when it is not sealed
    const decoded = (item: string): string => {
      try {
        return atob(item)
      } catch {
        return ''
      }
    }
    const text = (value: unknown): string =>
      JSON.stringify(value, (_, item: unknown) =>
        typeof item === 'string'
          ? item + decoded(item)
          : item instanceof ArrayBuffer
            ? String.fromCharCode(...new Uint8Array(item))
            : ArrayBuffer.isView(item)
              ? String.fromCharCode(
                  ...new Uint8Array(
                    item.buffer,
                    item.byteOffset,
                    item.byteLength
                  )
                )
              : item
      )
    const names = (await indexedDB.databases())
      .map(database => database.name ?? '')
      .filter(dbName => dbName.endsWith('::matrix-sdk-crypto'))
    let cryptoText = ''
    for (const dbName of names) {
      const db = await open(dbName)
      for (const store of db.objectStoreNames) {
        cryptoText += text(await rows(db, store))
      }
      db.close()
    }
    const vault = await open('twake-chat-session')
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = vault
        .transaction('session')
        .objectStore('session')
        .getAllKeys()
      request.onsuccess = () => {
        resolve(request.result)
      }
      request.onerror = () => {
        reject(request.error ?? new Error('cannot read'))
      }
    })
    vault.close()
    return {
      cryptoDatabases: names,
      cryptoText,
      hasWrappedStoreKey: keys.some(
        key => typeof key === 'string' && key.startsWith('store-key:')
      )
    }
  })

  expect(disk.cryptoDatabases).toHaveLength(1)
  expect(disk.cryptoText.length).toBeGreaterThan(1000)
  expect(disk.cryptoText).not.toContain('@alice:localhost')
  expect(disk.cryptoText).not.toContain('diffie_hellman_key')
  expect(disk.hasWrappedStoreKey).toBe(true)

  // The store opens again with its key: the message is still read, and the
  // next one still goes out encrypted
  await browser.evaluate(() => {
    window.location.reload()
  })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  await expect(message('Before the reload')).toHaveCount(1)
  await input.fill('After the reload')
  await screen.getByTestId('composer-send').click()
  await expect(message('After the reload')).toHaveCount(1)
  await expect(
    message('After the reload').getByTestId('message-sending')
  ).toHaveCount(0)
  expect(await bobReadsLastContent(roomId)).toHaveProperty('ciphertext')
})
