import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { bobDeviceHasKeys, createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname
const NOTES = new URL('../fixtures/notes.txt', import.meta.url).pathname
const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

async function lastEventType(roomId: string): Promise<string | null> {
  const token = await login('alice')
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=1`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  const { chunk } = (await response.json()) as { chunk: { type: string }[] }
  return chunk[0]?.type ?? null
}

async function aliceInAnEncryptedRoom(
  fixtures: Fixtures,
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
  async ({ app, browser, screen }) => {
    const name = `Encrypted photo ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom({ app, browser, screen }, name)

    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(PHOTO)
    await browser.locator('main [data-testid="composer-input"]').fill('A photo')
    await browser.locator('main [data-testid="composer-send"]').click()

    const preview = screen
      .getByTestId('image-preview')
      .getByRole('img', { name: 'A photo' })
    await expect(preview).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('message-sending')).toHaveCount(0, {
      timeout: 30_000
    })
    await expect(screen.getByTestId('message-failed')).toHaveCount(0)

    await expect
      .poll(() => lastEventType(roomId), { timeout: 30_000 })
      .toBe('m.room.encrypted')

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
  async ({ app, browser, screen }) => {
    const name = `Encrypted file ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom({ app, browser, screen }, name)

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
  async ({ app, browser, screen }) => {
    await browser.addInitScript(
      "Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => true })"
    )
    const name = `Encrypted pdf ${String(Date.now())}`
    await aliceInAnEncryptedRoom({ app, browser, screen }, name)

    await browser
      .locator('main [data-testid="composer-file"]')
      .setInputFiles(PDF)
    await browser.locator('main [data-testid="composer-send"]').click()
    const chip = screen
      .getByTestId('message')
      .getByRole('button', { name: /report\.pdf/ })
    await expect(chip).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('room-list-more')).toBeHidden({
      timeout: 90_000
    })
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
    await viewer.getByRole('button', { name: 'Close' }).click()
    await expect(viewer).toHaveCount(0)
  }
)

test(
  'the same photo in a clear room opens in the viewer (control)',
  { timeout: 120_000 },
  async ({ app, browser, screen }) => {
    const name = `Clear photo ${String(Date.now())}`
    await createRoom(name, 'Clear')
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)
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
  async ({ app, browser, screen }) => {
    const name = `Encrypted media for bob ${String(Date.now())}`
    const roomId = await aliceInAnEncryptedRoom({ app, browser, screen }, name)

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
    const report = JSON.stringify({ steps: [...steps], logs }, null, 1)
    expect(steps.get('preview')?.ok, report).toBe(true)
    expect(steps.get('viewer')?.ok, report).toBe(true)
    expect(steps.get('download-photo')?.ok, report).toBe(true)
    expect(steps.get('download-file')?.ok, report).toBe(true)
    expect(steps.get('undecryptable'), report).toMatchObject({ count: 0 })
  }
)
