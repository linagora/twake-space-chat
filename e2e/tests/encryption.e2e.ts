// Encrypted rooms, read by the other side: a person on her next device (the
// keys travel through the key backup of the server), two people each in the
// app (the keys travel to-device). Needs the encryption of alice and bob set
// up by scripts/seed-encryption.mjs.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobInTheApp } from './bobInTheApp'
import { openRoom, signIn } from './flows'
import {
  aliceBackedUpSessions,
  bobDeviceHasKeys,
  bobReadsLastContent,
  findRoomId
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a message written in an encrypted room is read on the next device', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `History ${stamp}`
  const secret = `kept for my next device ${stamp}`
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-encrypted').check()
  await screen.getByTestId('create-submit').click()
  await screen.getByTestId('composer-input').fill(secret)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: secret })
  await expect(sent).toBeVisible({ timeout: 30_000 })
  await expect(sent.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })

  // The key of the room is in the backup of the server
  const roomId = await findRoomId(name)
  await expect
    .poll(() => aliceBackedUpSessions(roomId), { timeout: 60_000 })
    .toBeGreaterThan(0)

  // This device goes: signed out, its storage emptied
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(async () => {
    for (const { name: database } of await indexedDB.databases())
      if (database) indexedDB.deleteDatabase(database)
    localStorage.clear()
    return true
  })

  // A new device reads it
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
  await openRoom(fixtures, name)
  await expect(
    screen.getByTestId('message').filter({ hasText: secret })
  ).toBeVisible({ timeout: 90_000 })
  await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
})

test('two people write to each other in an encrypted group, each reads the other', async fixtures => {
  const { screen, app } = fixtures
  const stamp = String(Date.now())
  const name = `Encrypted pair ${stamp}`
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-people-search').fill('bob')
  await screen
    .getByTestId('create-people-option')
    .filter({ hasText: 'bob' })
    .first()
    .click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-encrypted').check()
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  const roomId = await findRoomId(name)

  // Bob joins in his own app (D248), a device that appeared just now
  const bob = await bobInTheApp(app.baseUrl ?? '', roomId)
  try {
    await expect
      .poll(() => bobDeviceHasKeys(bob.deviceId), { timeout: 60_000 })
      .toBe(true)
    // ponytail: alice learns of the new device from her sync, no signal in the page
    await new Promise(resolve => setTimeout(resolve, 3000))
    const secret = `secret of alice ${stamp}`
    await screen.getByTestId('composer-input').fill(secret)
    await screen.getByTestId('composer-send').click()
    const sent = screen.getByTestId('message').filter({ hasText: secret })
    await expect(sent.getByTestId('message-sending')).toHaveCount(0, {
      timeout: 30_000
    })

    // His app decrypts it
    await expect
      .poll(() => bob.read().some(text => text.includes(secret)), {
        timeout: 60_000
      })
      .toBe(true)
    expect(bob.undecryptable()).toBe(0)

    // And hers decrypts his answer
    const answer = `answer of bob ${stamp}`
    bob.say(answer)
    await expect(
      screen.getByTestId('message').filter({ hasText: answer })
    ).toBeVisible({ timeout: 60_000 })
    await expect(screen.getByTestId('undecryptable')).toHaveCount(0)

    // The server never had the text
    const content = await bobReadsLastContent(roomId)
    expect(content).toHaveProperty('ciphertext')
    expect(JSON.stringify(content)).not.toContain(answer)
  } finally {
    bob.stop()
  }
})

test('alice verifies bob by comparing emojis, then bob shows as verified', async fixtures => {
  const { screen, browser, app } = fixtures
  await signIn(fixtures)
  // The device holds the keys of the identity, which signing a person needs
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
  const roomId = await findRoomId('Child project 1')
  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?user=${encodeURIComponent('@bob:localhost')}`
  )
  await expect(screen.getByTestId('profile-panel')).toBeVisible({
    timeout: 30_000
  })

  // Bob in a process of his own: it accepts and prints his emojis
  const bob = spawn(
    process.execPath,
    [fileURLToPath(new URL('bob-verifies.mjs', import.meta.url))],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  const lines: string[] = []
  const printed = async (prefix: string): Promise<string> => {
    await expect
      .poll(() => lines.some(line => line.startsWith(prefix)), {
        timeout: 60_000
      })
      .toBe(true)
    return lines.find(line => line.startsWith(prefix)) ?? ''
  }
  createInterface({ input: bob.stdout }).on('line', line => lines.push(line))
  try {
    await printed('READY')
    await screen.getByTestId('profile-verify').click({ timeout: 30_000 })

    await expect(screen.getByTestId('verification-emojis')).toBeVisible({
      timeout: 60_000
    })
    const shown = await browser.evaluate(
      () =>
        document.querySelector('[data-testid="verification-emojis"]')
          ?.textContent ?? ''
    )
    expect((await printed('SAS ')).slice('SAS '.length)).toBe(shown)

    // Both sides say the emojis match
    await screen.getByTestId('verification-same').click()
    bob.stdin.write('CONFIRM\n')
    await expect(screen.getByTestId('verification-dialog')).toContainText(
      'Person verified',
      { timeout: 60_000 }
    )
    await printed('DONE')

    // Closed, the profile marks bob as verified
    await screen.getByRole('button', { name: 'Close' }).click()
    await expect(screen.getByTestId('profile-verify')).toContainText(
      'Verified',
      { timeout: 30_000 }
    )
  } finally {
    bob.kill('SIGTERM')
  }
})
