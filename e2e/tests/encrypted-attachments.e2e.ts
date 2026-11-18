// Media of an encrypted room work as in a clear one: what alice attaches is
// sent, shown as a preview, opened in the viewer and downloaded, and the
// server holds no plain bytes of it (Matrix spec, encrypted attachments).
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobDeviceHasKeys, createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname
const NOTES = new URL('../fixtures/notes.txt', import.meta.url).pathname
const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

/** The type of the last event of the room, as the server holds it. */
async function lastEventType(roomId: string): Promise<string | null> {
  const token = await login('alice')
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  const { chunk } = (await response.json()) as { chunk: { type: string }[] }
  return chunk[0]?.type ?? null
}

/**
 * Alice, signed in, in an encrypted room made through the API (bob is in it).
 * The page holds two composers (the thread panel keeps its own mounted): the
 * steps below take the one of `main`.
 */
async function aliceInAnEncryptedRoom(
  fixtures: Parameters<typeof signIn>[0],
  name: string
): Promise<string> {
  const { screen, browser } = fixtures
  const roomId = await createRoom(name, `Welcome to ${name}`, [], {
    encrypted: true
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 90_000
  })
  await openRoom(fixtures, name)
  return roomId
}

test(
  'a photo sent in an encrypted room shows its preview, opens in the viewer and is stored encrypted',
  { timeout: 240_000 },
  async fixtures => {
    const { screen, browser } = fixtures
    const name = `Encrypted photo ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom(fixtures, name)

    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(PHOTO)
    await browser.locator('main [data-testid="composer-input"]').fill('A photo')
    await browser.locator('main [data-testid="composer-send"]').click()

    // Sent: the message is on the server, no « failed » left on the screen
    const preview = screen
      .getByTestId('image-preview')
      .getByRole('img', { name: 'A photo' })
    await expect(preview).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('message-sending')).toHaveCount(0, {
      timeout: 30_000
    })
    await expect(screen.getByTestId('message-failed')).toHaveCount(0)

    // The server holds an encrypted event, never the message itself
    await expect
      .poll(() => lastEventType(roomId), { timeout: 30_000 })
      .toBe('m.room.encrypted')

    // The viewer shows the picture
    await screen.getByTestId('image-preview').first().click()
    const viewer = screen.getByTestId('image-viewer')
    await expect(viewer.getByRole('img', { name: 'A photo' })).toBeVisible({
      timeout: 30_000
    })
    await viewer.getByRole('button', { name: 'Close' }).click()
    await expect(viewer).toHaveCount(0)
  }
)

test(
  'a file sent in an encrypted room is sent and shown, stored encrypted (bob downloads it below)',
  { timeout: 240_000 },
  async fixtures => {
    const { screen, browser } = fixtures
    const name = `Encrypted file ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom(fixtures, name)

    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(NOTES)
    await browser.locator('main [data-testid="composer-send"]').click()
    const chip = screen
      .getByTestId('message')
      .getByRole('button', { name: /notes\.txt/ })
    await expect(chip).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('message-sending')).toHaveCount(0, {
      timeout: 30_000
    })
    await expect(screen.getByTestId('message-failed')).toHaveCount(0)
    await expect
      .poll(() => lastEventType(roomId), { timeout: 30_000 })
      .toBe('m.room.encrypted')
  }
)

test(
  'a PDF sent in an encrypted room opens in the viewer',
  { timeout: 240_000 },
  async fixtures => {
    const { screen, browser } = fixtures
    await browser.addInitScript(
      "Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => true })"
    )
    const name = `Encrypted pdf ${String(Date.now())}`
    await aliceInAnEncryptedRoom(fixtures, name)

    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(PDF)
    await browser.locator('main [data-testid="composer-send"]').click()
    const chip = screen
      .getByTestId('message')
      .getByRole('button', { name: /report\.pdf/ })
    await expect(chip).toBeVisible({ timeout: 30_000 })
    // A stack with many rooms keeps widening the list, 100 rooms at a time,
    // and that re-render closes a viewer opened meanwhile: let it end first
    await expect(screen.getByTestId('room-list-more')).toBeHidden({
      timeout: 90_000
    })
    // The folded window of an unread thread of alice (D690) floats over the
    // foot of the last bubble and can take the click: close it first
    await browser.evaluate(() => {
      document
        .querySelectorAll<HTMLElement>('[data-testid="thread-close"]')
        .forEach(button => {
          button.click()
        })
    })
    await chip.click()
    const viewer = screen.getByTestId('image-viewer')
    await expect(viewer.getByTestId('pdf-viewer-frame')).toBeVisible({
      timeout: 30_000
    })
    // Closed before the axe check of afterEach, as pdf-viewer.e2e.ts does:
    // axe hangs on the PDF plugin frame of an open viewer
    await viewer.getByRole('button', { name: 'Close' }).click()
    await expect(viewer).toHaveCount(0)
  }
)

// A clear room, the same steps: tells a media problem from an encryption one
test(
  'the same photo in a clear room opens in the viewer (control)',
  { timeout: 120_000 },
  async fixtures => {
    const { screen, browser } = fixtures
    const name = `Clear photo ${String(Date.now())}`
    await createRoom(name, 'Clear')
    await signIn(fixtures)
    await openRoom(fixtures, name)
    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(PHOTO)
    await browser.locator('main [data-testid="composer-input"]').fill('A photo')
    await browser.locator('main [data-testid="composer-send"]').click()
    await expect(
      screen.getByTestId('image-preview').getByRole('img', { name: 'A photo' })
    ).toBeVisible({ timeout: 30_000 })
  }
)

test(
  'bob, on his own device, previews, opens and downloads what alice sent in an encrypted room',
  { timeout: 360_000 },
  async fixtures => {
    const { screen, app, browser } = fixtures
    const name = `Encrypted media for bob ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom(fixtures, name)

    // Bob's app, a device that appeared just now, joined at once (D248)
    const bob = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('bob-media.mjs', import.meta.url)),
        app.baseUrl ?? '',
        roomId,
        PHOTO,
        NOTES
      ],
      {
        stdio: ['ignore', 'pipe', 'inherit'],
        env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
      }
    )
    const logs: string[] = []
    const steps = new Map<string, { ok?: boolean; [key: string]: unknown }>()
    let deviceId = ''
    let done: () => void = () => undefined
    const finished = new Promise<void>(resolve => {
      done = resolve
    })
    createInterface({ input: bob.stdout }).on('line', line => {
      if (line.startsWith('OPEN ')) deviceId = line.slice('OPEN '.length)
      else if (line.startsWith('LOG ')) logs.push(line.slice('LOG '.length))
      else if (line.startsWith('STEP ')) {
        const [, key, json] = /^STEP (\S+) (.*)$/.exec(line) ?? []
        if (key && json) steps.set(key, JSON.parse(json))
      } else if (line.startsWith('FAILED')) logs.push(line)
      if (line === 'DONE' || line.startsWith('FAILED')) done()
    })
    bob.on('exit', () => {
      done()
    })
    try {
      await expect.poll(() => deviceId, { timeout: 120_000 }).not.toBe('')
      await expect
        .poll(() => bobDeviceHasKeys(deviceId), { timeout: 60_000 })
        .toBe(true)
      // ponytail: alice learns of the new device from her sync, no signal in the page
      await new Promise(resolve => setTimeout(resolve, 3000))

      await browser
        .locator('main [data-testid="composer-file"]')
        .setInputFiles(PHOTO)
      await browser.locator('main [data-testid="composer-send"]').click()
      await expect(screen.getByTestId('image-preview')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('message-sending')).toHaveCount(0, {
        timeout: 30_000
      })
      await browser
        .locator('main [data-testid="composer-file"]')
        .setInputFiles(NOTES)
      await browser.locator('main [data-testid="composer-send"]').click()
      await expect(
        screen
          .getByTestId('message')
          .getByRole('button', { name: /notes\.txt/ })
      ).toBeVisible({ timeout: 30_000 })
      await expect(screen.getByTestId('message-sending')).toHaveCount(0, {
        timeout: 30_000
      })

      await finished
    } finally {
      bob.kill('SIGTERM')
    }
    // What Bob's browser logged: the real cause when a step fails
    const report = JSON.stringify({ steps: [...steps], logs }, null, 1)
    expect(steps.get('preview')?.ok, report).toBe(true)
    expect(steps.get('viewer')?.ok, report).toBe(true)
    expect(steps.get('download-photo')?.ok, report).toBe(true)
    expect(steps.get('download-file')?.ok, report).toBe(true)
    expect(steps.get('undecryptable'), report).toMatchObject({ count: 0 })
  }
)
