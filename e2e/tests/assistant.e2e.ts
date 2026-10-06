import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  aliceDirectRoomWith,
  bobInvitesAlice,
  createRoom,
  login
} from './rooms'

// The assistant of the user (DECISION.md D27), provisioned by the real ToM
// of the stack (`POST /_twake/v1/bots/me`, the module `bots` of ToM-Server):
// the account @bot_alice, its Hermes profile under .data/hermes/profiles, its
// keys published by Hermes once restarted on the new profile. Without the
// assistants (no OPENROUTER_API_KEY: ToM answers 404) the tests skip.
const TOM = 'http://127.0.0.1:3001'
const COMPOSE = fileURLToPath(
  new URL('../docker/docker-compose.yaml', import.meta.url)
)
const READY_WAIT_MS = 240_000

const run = promisify(execFile)

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

interface MyBot {
  userId: string
  deviceId: string
  masterKey: string
}

async function askTom(
  token: string
): Promise<{ status: number; bot: MyBot | null }> {
  const response = await fetch(`${TOM}/_twake/v1/bots/me`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    }
  })
  return {
    status: response.status,
    bot: response.ok ? ((await response.json()) as MyBot) : null
  }
}

/**
 * The assistant of alice, from ToM. A first call provisions it and answers
 * 503 until Hermes publishes the keys of the bot: Hermes learns about a new
 * profile at its start (its container boot reconciles the profiles), so the
 * stack restarts it once. Null when ToM has no assistants (404).
 */
async function myBot(): Promise<MyBot | null> {
  const token = await login('alice')
  let answer = await askTom(token)
  if (answer.status === 404) return null
  if (answer.status === 503) {
    await run('docker', [
      'compose',
      '-f',
      COMPOSE,
      '--profile',
      'bots',
      'restart',
      'hermes'
    ])
  }
  const deadline = Date.now() + READY_WAIT_MS
  while (!answer.bot) {
    if (Date.now() > deadline)
      throw new Error(
        `ToM never answered the bot (last status ${String(answer.status)})`
      )
    await new Promise(resolve => setTimeout(resolve, 5000))
    answer = await askTom(token)
  }
  return answer.bot
}

test('a user opens the encrypted conversation with their assistant, verified by Twake', async fixtures => {
  const { screen } = fixtures
  const bot = await myBot()
  if (!bot) {
    console.warn(
      'No assistants on the stack (OPENROUTER_API_KEY unset): skipped'
    )
    return
  }
  expect(bot.userId).toBe('@bot_alice:localhost')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })

  await screen.getByTestId('open-assistant').click({ timeout: 30_000 })
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  // ToM names the bot after its owner
  await expect(screen.getByTestId('info-panel')).toContainText(
    'alice — assistant',
    { timeout: 30_000 }
  )

  // The commands ToM announced for the bot are offered after « / », and the
  // bot answers
  const composer = screen.getByTestId('composer-input')
  await composer.click()
  await composer.fill('/hel')
  await expect(screen.getByTestId('command-suggestion').first()).toContainText(
    'help',
    {
      timeout: 60_000
    }
  )
  await screen.getByTestId('command-suggestion').first().click()
  await composer.press('Enter')
  await expect(
    screen.getByTestId('message').filter({ hasText: 'assistant' }).first()
  ).toBeVisible({ timeout: 120_000 })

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
  const { screen } = fixtures
  const bot = await myBot()
  if (!bot) {
    console.warn(
      'No assistants on the stack (OPENROUTER_API_KEY unset): skipped'
    )
    return
  }
  const ownRoom = await createRoom(`Assistant room ${String(Date.now())}`, 'hi')
  const guestRoom = await bobInvitesAlice(`Guest room ${String(Date.now())}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open(`/rooms/${encodeURIComponent(ownRoom)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('invite-assistant').click({ timeout: 30_000 })
  await expect(
    screen.getByTestId('member').filter({ hasText: 'alice — assistant' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite-assistant')).toHaveCount(0)

  await fixtures.app.open(`/rooms/${encodeURIComponent(guestRoom)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('info-panel')).toContainText('Guest room')
  await expect(screen.getByTestId('invite-assistant')).toHaveCount(0)
})
