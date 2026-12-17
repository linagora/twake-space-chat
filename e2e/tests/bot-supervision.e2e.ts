import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { lastContentAs, registerStranger } from './rooms'
import { SIDE_SERVICE } from './sideService'
import { routeTwakeServices } from './twakeServices'

const HOMESERVER = 'http://127.0.0.1:8008'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, x-matrix-server-name',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'retry-after'
}
const OWNER_LINE = 'Its owner can read this conversation'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function matrix(
  method: string,
  path: string,
  token: string,
  body?: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return (await response.json()) as Record<string, unknown>
}

async function botRoomWithAlice(name: string): Promise<{
  userId: string
  token: string
  deviceId: string
  roomId: string
}> {
  const { strangerId, stranger } = await registerStranger('bot.alice.hermes')
  const roomId = (
    await matrix('POST', '/_matrix/client/v3/createRoom', stranger, {
      name,
      invite: ['@alice:localhost']
    })
  ).room_id as string
  await matrix(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/hello${String(Date.now())}`,
    stranger,
    { msgtype: 'm.text', body: 'Hello from the agent' }
  )
  const { device_id } = await matrix(
    'GET',
    '/_matrix/client/v3/account/whoami',
    stranger
  )
  return {
    userId: strangerId,
    token: stranger,
    deviceId: device_id as string,
    roomId
  }
}

test('a person sees that the owner of a bot in the room can read the conversation', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await botRoomWithAlice(`Agent room ${stamp}`)
  await routeTwakeServices(browser)
  await signIn({ app, browser, screen })

  await screen
    .getByTestId('room-row')
    .filter({ hasText: `Agent room ${stamp}` })
    .click({ timeout: 60_000 })

  await expect(screen.getByText(OWNER_LINE)).toBeVisible({ timeout: 30_000 })
})

test('the owner reads as the bot, then takes over, and what they write is marked', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const bot = await botRoomWithAlice(`Supervised ${stamp}`)
  await browser.route(`${SIDE_SERVICE}/bots**`, route => {
    const { method, url } = route.request
    const path = new URL(url).pathname
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS })
    if (method === 'GET' && path === '/bots') {
      return route.fulfill({ status: 200, headers: CORS, json: [] })
    }
    if (method === 'POST' && path === '/bots') {
      return route.fulfill({
        status: 201,
        headers: CORS,
        json: {
          userId: bot.userId,
          supervision: { accessToken: bot.token, deviceId: bot.deviceId }
        }
      })
    }
    return route.fulfill({ status: 204, headers: CORS })
  })
  await routeTwakeServices(browser)
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-bots').click()
  await screen.getByRole('button', { name: 'New bot' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Create a bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hermes')
  await dialog.getByRole('button', { name: 'Create' }).click()

  await screen.getByTestId('open-accounts').click()
  const entry = screen
    .getByTestId('accounts-row')
    .filter({ hasText: bot.userId })
  await expect(entry).toContainText('Bot · supervised', { timeout: 60_000 })
  await entry.getByTestId('accounts-open').click()
  await screen.getByTestId('nav-chat').click()

  await screen
    .getByTestId('room-row')
    .filter({ hasText: `Supervised ${stamp}` })
    .click({ timeout: 60_000 })
  await expect(screen.getByText(/^Reading as .* \(read only\)$/)).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByRole('textbox', { name: 'Message' })).toHaveCount(0)

  await screen.getByRole('button', { name: 'Take over' }).click()
  const field = screen.getByRole('textbox', { name: 'Message' })
  await field.fill(`Owner speaking ${stamp}`)
  await field.press('Enter')
  await expect(
    screen.getByText(`Owner speaking ${stamp}`, { exact: true })
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(async () => {
      const content = await lastContentAs(bot.token, bot.roomId)
      return [content.body, content['app.twake.bot.sent_by_owner']]
    })
    .toEqual([`Owner speaking ${stamp}`, true])
})
