import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceDirectRoomWith, bobInvitesAlice, createRoom } from './rooms'

// The assistant of the user (DECISION.md D27): what ToM answers to
// `POST /_twake/v1/bots/me` is, on the test stack, the demo bot of Hermes,
// whose identity scripts/hermes-identity.mjs made (.data/hermes/bot.json).
// Without the bot (no OPENROUTER_API_KEY) the tests skip themselves.
const TOM = 'http://127.0.0.1:3001'
const BOT_FILE = fileURLToPath(
  new URL('../.data/hermes/bot.json', import.meta.url)
)
const BOT_WAIT_MS = 120_000

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** The answer of ToM, once hermes-identity.mjs wrote it; null without bot. */
async function myBot(): Promise<{ userId: string } | null> {
  const deadline = Date.now() + BOT_WAIT_MS
  while (!existsSync(BOT_FILE)) {
    if (
      !existsSync(fileURLToPath(new URL('../.data/hermes', import.meta.url)))
    ) {
      return null
    }
    if (Date.now() > deadline) return null
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  return JSON.parse(readFileSync(BOT_FILE, 'utf8')) as { userId: string }
}

/** ToM, answered here: the bot of the stack is the assistant of alice. */
async function tomGivesTheBot(
  browser: Parameters<Parameters<typeof test>[1]>[0]['browser']
): Promise<void> {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'POST'
  }
  await browser.route(`${TOM}/_twake/v1/bots/me`, async route => {
    await route.fulfill({
      status: 200,
      headers: cors,
      body: readFileSync(BOT_FILE, 'utf8'),
      contentType: 'application/json'
    })
  })
}

test('a user opens the encrypted conversation with their assistant, verified by Twake', async fixtures => {
  const { screen, browser } = fixtures
  const bot = await myBot()
  if (!bot) {
    console.warn('No bot on the stack (OPENROUTER_API_KEY unset): skipped')
    return
  }
  await tomGivesTheBot(browser)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })

  await screen.getByTestId('open-assistant').click()
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('info-panel')).toContainText('hermes_demo', {
    timeout: 30_000
  })

  // The bot is the assistant ToM attested: shown as such on its profile
  const roomId = await aliceDirectRoomWith(bot.userId)
  if (!roomId) throw new Error('No direct room with the bot')
  await fixtures.app.open(
    `/rooms/${encodeURIComponent(roomId)}?user=${encodeURIComponent(bot.userId)}`
  )
  await expect(screen.getByTestId('verified-by-twake')).toBeVisible({
    timeout: 30_000
  })
})

test('the owner of a room invites their assistant; a guest cannot', async fixtures => {
  const { screen, browser } = fixtures
  const bot = await myBot()
  if (!bot) {
    console.warn('No bot on the stack (OPENROUTER_API_KEY unset): skipped')
    return
  }
  await tomGivesTheBot(browser)
  const ownRoom = await createRoom(`Assistant room ${String(Date.now())}`, 'hi')
  const guestRoom = await bobInvitesAlice(`Guest room ${String(Date.now())}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open(`/rooms/${encodeURIComponent(ownRoom)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('invite-assistant').click({ timeout: 30_000 })
  await expect(
    screen.getByTestId('member').filter({ hasText: 'hermes_demo' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite-assistant')).toHaveCount(0)

  await fixtures.app.open(`/rooms/${encodeURIComponent(guestRoom)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('info-panel')).toContainText('Guest room')
  await expect(screen.getByTestId('invite-assistant')).toHaveCount(0)
})
