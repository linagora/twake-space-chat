// Encrypted rooms, read by the other side: a person on her next device (the
// keys travel through the key backup of the server), what she wrote or what
// bob wrote, a history longer than a page; two people each in the app (the
// keys travel to-device), in a group, in a direct message encrypted later,
// for a member added later. Needs the encryption of alice and bob set up by
// scripts/seed-encryption.mjs.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type BobInTheApp, bobInTheApp } from './bobInTheApp'
import { type Fixtures, openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceBackedUpSessionIds,
  aliceBackedUpSessions,
  aliceMarksDirectWithBob,
  bobDeviceHasKeys,
  bobReadsLastContent,
  createRoom,
  findRoomId,
  joinAs,
  lastContentAs,
  login,
  readRoomState
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

declare global {
  interface Window {
    secondTab?: Window | null
  }
}

test('a message written in an encrypted room is read on the next device', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `History ${stamp}`
  const secret = `kept for my next device ${stamp}`
  await signIn({ app, browser, screen })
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
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('message').filter({ hasText: secret })
  ).toBeVisible({ timeout: 90_000 })
  await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
})

test('two people write to each other in an encrypted group, each reads the other', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Encrypted pair ${stamp}`
  await signIn({ app, browser, screen })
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

test(
  'a direct message encrypted later from its info: bob, already in it, reads alice in his app, and she reads him',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Encrypted later ${stamp}`
    const roomId = await createRoom(name, `Still in the clear ${stamp}`)
    await aliceMarksDirectWithBob(roomId)
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('device-unlocked')).toBeAttached({
      timeout: 90_000
    })
    await openRoom({ screen }, name)

    // Bob was in the room before its key existed, his app open on it
    const bob = await bobInTheApp(app.baseUrl ?? '', roomId)
    try {
      await showRoomInfo({ screen })
      await screen.getByTestId('info-encrypted').click({ timeout: 30_000 })
      await expect
        .poll(() => readRoomState(roomId, 'm.room.encryption', ''), {
          timeout: 30_000
        })
        .toMatchObject({ algorithm: 'm.megolm.v1.aes-sha2' })
      await closeRoomInfo({ screen })
      await untilAliceKnowsDeviceOf(bob)

      const secret = `secret after the switch ${stamp}`
      await aliceWrites({ screen }, secret)
      await bobReadsInHisApp(bob, secret)

      const answer = `answer of bob after the switch ${stamp}`
      bob.say(answer)
      await expect(
        screen.getByTestId('message').filter({ hasText: answer })
      ).toBeVisible({ timeout: 60_000 })
      await expect(screen.getByTestId('undecryptable')).toHaveCount(0)

      // From the switch on, the server holds no text
      const content = await bobReadsLastContent(roomId)
      expect(content).toHaveProperty('ciphertext')
      expect(JSON.stringify(content)).not.toContain(answer)
    } finally {
      bob.stop()
    }
  }
)

test(
  'a member added later to an encrypted group reads what is written after he joined',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Added later ${stamp}`
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('device-unlocked')).toBeAttached({
      timeout: 90_000
    })
    // Nothing is written before he comes: a key made for the members of
    // that time is not his to read
    const roomId = await aliceCreatesEncryptedGroup({ screen }, name)

    // « Add members » of the info
    await showRoomInfo({ screen })
    const panel = screen.getByTestId('info-panel')
    await panel.getByTestId('invite-member').click({ timeout: 30_000 })
    await screen.getByPlaceholder('Search contacts').fill('bob')
    await screen
      .getByTestId('add-member-option')
      .filter({ hasText: '@bob' })
      .click({ timeout: 30_000 })
    await screen.getByTestId('add-members-submit').click()
    await expect(
      panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
    ).toContainText('Invited', { timeout: 30_000 })
    await closeRoomInfo({ screen })

    // He joins, as his app does at once (D248), then opens it on a new device
    await joinAs(await login('bob'), roomId)
    const bob = await bobInTheApp(app.baseUrl ?? '', roomId)
    try {
      await untilAliceKnowsDeviceOf(bob)
      const secret = `for the newcomer ${stamp}`
      await aliceWrites({ screen }, secret)
      await bobReadsInHisApp(bob, secret)
    } finally {
      bob.stop()
    }
  }
)

test(
  "bob's message in an encrypted room is read on alice's next device",
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `History of bob ${stamp}`
    const said = `from bob, for her next device ${stamp}`
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('device-unlocked')).toBeAttached({
      timeout: 90_000
    })
    const roomId = await aliceCreatesEncryptedGroup({ screen }, name, {
      withBob: true
    })

    const bob = await bobInTheApp(app.baseUrl ?? '', roomId)
    try {
      bob.say(said)
      await expect(
        screen.getByTestId('message').filter({ hasText: said })
      ).toBeVisible({ timeout: 60_000 })
      await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
      // Alice's device put the key of bob's message in her backup
      const { session_id: session } = await lastContentAs(
        await login('alice'),
        roomId
      )
      expect(typeof session).toBe('string')
      await expect
        .poll(() => aliceBackedUpSessionIds(roomId), { timeout: 60_000 })
        .toContain(session)
    } finally {
      // Gone, as her device: only the backup holds the key now
      bob.stop()
    }

    await aliceOnHerNextDevice({ app, browser, screen })
    await openRoom({ screen }, name)
    await expect(
      screen.getByTestId('message').filter({ hasText: said })
    ).toBeVisible({ timeout: 90_000 })
    await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
  }
)

test(
  'on the next device, « Load earlier messages » reads an encrypted history the app wrote, longer than a page',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Long history ${stamp}`
    // Two pages of history (30 each) beyond what the sync brings
    const count = 60
    const line = (n: number): string => `Line ${String(n)} of ${stamp}`
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('device-unlocked')).toBeAttached({
      timeout: 90_000
    })
    const roomId = await aliceCreatesEncryptedGroup({ screen }, name)
    // Written in the app: the API cannot encrypt
    for (let n = 1; n <= count; n += 1) await aliceWrites({ screen }, line(n))
    const { session_id: session } = await lastContentAs(
      await login('alice'),
      roomId
    )
    expect(typeof session).toBe('string')
    await expect
      .poll(() => aliceBackedUpSessionIds(roomId), { timeout: 60_000 })
      .toContain(session)

    await aliceOnHerNextDevice({ app, browser, screen })
    await openRoom({ screen }, name)
    const timeline = screen.getByTestId('timeline')
    await expect(timeline).toContainText(line(count), { timeout: 90_000 })
    await expect(timeline).not.toContainText(line(1))
    const older = screen.getByRole('button', { name: 'Load earlier messages' })
    await expect(older).toBeVisible()
    // A page at a time, until the first line is there
    for (let page = 0; page < 5; page += 1) {
      if ((await screen.getByText(line(1)).count()) > 0) break
      const before = await screen.getByTestId('message').count()
      await older.click()
      await expect
        .poll(() => screen.getByTestId('message').count(), { timeout: 60_000 })
        .toBeGreaterThan(before)
    }
    await expect(
      screen.getByTestId('message').filter({ hasText: line(1) })
    ).toBeVisible()
    // Every line read, none left « Unable to decrypt »
    await expect(screen.getByTestId('undecryptable')).toHaveCount(0)
    await expect(
      screen.getByTestId('message').filter({ hasText: ` of ${stamp}` })
    ).toHaveCount(count)
  }
)

test('alice verifies bob by comparing emojis, then bob shows as verified', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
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

    // Closed, it stays closed after a reload: a second tab keeps the shared
    // worker (D19), and its client, alive meanwhile
    await browser.evaluate(() => {
      window.secondTab = window.open('/', '_blank')
    })
    await expect
      .poll(
        () =>
          browser.evaluate(
            () =>
              window.secondTab?.location.origin === window.location.origin &&
              window.secondTab.document.querySelector(
                '[data-testid="room-list"]'
              ) !== null
          ),
        { timeout: 30_000 }
      )
      .toBe(true)
    await browser.reload()
    await expect(screen.getByTestId('profile-verify')).toContainText(
      'Verified',
      { timeout: 60_000 }
    )
    // ponytail: the dialog reads the verification as the screen mounts,
    // before the profile has its trust: no later signal to wait for
    await expect(screen.getByTestId('verification-dialog')).toHaveCount(0)
  } finally {
    await browser
      .evaluate(() => {
        window.secondTab?.close()
      })
      .catch(() => undefined)
    bob.kill('SIGTERM')
  }
})

/** Alice creates an encrypted group in the app, alone or with bob; its id. */
async function aliceCreatesEncryptedGroup(
  { screen }: Pick<Fixtures, 'screen'>,
  name: string,
  { withBob = false }: { withBob?: boolean } = {}
): Promise<string> {
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  if (withBob) {
    await screen.getByTestId('create-people-search').fill('bob')
    await screen
      .getByTestId('create-people-option')
      .filter({ hasText: 'bob' })
      .first()
      .click()
  }
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-encrypted').check()
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  return findRoomId(name)
}

/** Alice writes in the open room, until the server has her message. */
async function aliceWrites(
  { screen }: Pick<Fixtures, 'screen'>,
  text: string
): Promise<void> {
  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: text })
  await expect(sent).toBeVisible({ timeout: 30_000 })
  await expect(sent.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
}

/** Back to the conversation: the info is a column beside it, or in its place. */
async function closeRoomInfo({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen
    .getByTestId('info-close')
    .or(screen.getByTestId('info-back'))
    .click()
}

/** Bob's new device published its keys, and alice's app had time to learn of it. */
async function untilAliceKnowsDeviceOf(bob: BobInTheApp): Promise<void> {
  await expect
    .poll(() => bobDeviceHasKeys(bob.deviceId), { timeout: 60_000 })
    .toBe(true)
  // ponytail: alice learns of the new device from her sync, no signal in the page
  await new Promise(resolve => setTimeout(resolve, 3000))
}

/** Bob's app shows `text` in the clear, and no message it cannot decrypt. */
async function bobReadsInHisApp(bob: BobInTheApp, text: string): Promise<void> {
  await expect
    .poll(() => bob.read().some(read => read.includes(text)), {
      timeout: 60_000
    })
    .toBe(true)
  expect(bob.undecryptable()).toBe(0)
}

/** This device of alice goes (signed out, storage emptied); she signs in on a new one. */
async function aliceOnHerNextDevice(fixtures: Fixtures): Promise<void> {
  const { screen, browser } = fixtures
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(async () => {
    for (const { name: database } of await indexedDB.databases())
      if (database) indexedDB.deleteDatabase(database)
    localStorage.clear()
    return true
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
}
