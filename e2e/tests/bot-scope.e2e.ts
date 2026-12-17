import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom, login, registerStranger } from './rooms'
import { SIDE_SERVICE } from './sideService'
import { routeTwakeServices } from './twakeServices'

const HOMESERVER = 'http://127.0.0.1:8008'
const SCOPES = 'app.twake.bot.scopes'

async function membership(roomId: string, userId: string): Promise<unknown> {
  const token = await login('alice')
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent(userId)}`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  return response.ok
    ? ((await response.json()) as { membership: string }).membership
    : null
}
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers':
    'authorization, content-type, x-matrix-server-name',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-expose-headers': 'retry-after'
}

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function aliceScopes(content?: object): Promise<unknown> {
  const token = await login('alice')
  const url = `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent('@alice:localhost')}/account_data/${SCOPES}`
  if (content) {
    await fetch(url, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify(content)
    })
    return content
  }
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok ? await response.json() : null
}

test('an owner limits a bot to one channel, sees its token without a second button, then lifts the limit', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  // A real account on the server, so that the invitation of the owner lands
  // and its real token: the supervision signs in with it, the server refuses
  // a made-up one, and no token dialog would open
  const { strangerId: BOT, stranger } =
    await registerStranger('bot.alice.scoped')
  const { device_id: deviceId } = (await (
    await fetch(`${HOMESERVER}/_matrix/client/v3/account/whoami`, {
      headers: { authorization: `Bearer ${stranger}` }
    })
  ).json()) as { device_id: string }
  const bots: { userId: string; name: string }[] = []
  await browser.route(`${SIDE_SERVICE}/bots**`, route => {
    const { method, url } = route.request
    const path = new URL(url).pathname
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS })
    if (method === 'GET' && path === '/bots') {
      return route.fulfill({ status: 200, headers: CORS, json: bots })
    }
    if (method === 'POST' && path === '/bots') {
      bots.push({ userId: BOT, name: 'Scoped' })
      return route.fulfill({
        status: 201,
        headers: CORS,
        json: {
          userId: BOT,
          supervision: { accessToken: stranger, deviceId }
        }
      })
    }
    if (method === 'POST' && path.endsWith('/agent')) {
      return route.fulfill({
        status: 201,
        headers: CORS,
        json: { accessToken: 'agent-token-1', deviceId: 'AGENT' }
      })
    }
    return route.fulfill({ status: 204, headers: CORS })
  })
  await aliceScopes({})
  const stamp = String(Date.now())
  const kept = `Bot scope kept ${stamp}`
  const other = `Bot scope other ${stamp}`
  const keptId = await createRoom(kept, 'The bot may come here')
  const otherId = await createRoom(other, 'The bot may not')
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-bots')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-bots').click()

  await screen.getByRole('button', { name: 'New bot' }).click()
  const create = screen.getByRole('dialog', { name: 'Create a bot' })
  await create.getByRole('textbox', { name: 'Name' }).fill('Scoped')
  await create.getByRole('button', { name: 'Create' }).click()

  const panel = screen.getByRole('dialog', {
    name: 'Connect “Scoped” to your agent'
  })
  await expect(panel.getByRole('tab', { name: '.env file' })).toBeVisible()
  await panel.getByRole('button', { name: "I've copied it" }).click()
  await expect(panel).toHaveCount(0)

  const row = screen.getByRole('listitem').filter({ hasText: 'Scoped' })
  await expect(row).toContainText('All my rooms')

  await row.getByRole('button', { name: 'Channels' }).click()
  const dialog = screen.getByRole('dialog', {
    name: 'Where may “Scoped” go?'
  })
  await expect(
    dialog.getByRole('radio', { name: 'All my rooms' })
  ).toBeChecked()
  await dialog.getByRole('checkbox', { name: kept }).click()
  await expect(
    dialog.getByRole('radio', { name: 'Only these channels' })
  ).toBeChecked()
  await expect(dialog.getByText('1 channel')).toBeVisible()
  await expectNoAxeViolations(browser)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => aliceScopes()).toEqual({ [BOT]: { rooms: [keptId] } })
  // Saving « Only these channels » invites the bot there, and nowhere else
  // The supervised account of this browser may accept the invitation at once
  await expect.poll(() => membership(keptId, BOT)).toMatch(/^(invite|join)$/)
  expect(await membership(otherId, BOT)).toBeNull()
  await expect(row).toContainText(`Only in #${kept}`)

  await row.getByRole('button', { name: 'Channels' }).click()
  const again = screen.getByRole('dialog', { name: 'Where may “Scoped” go?' })
  await expect(again.getByRole('checkbox', { name: kept })).toBeChecked()
  await expect(again.getByRole('checkbox', { name: other })).not.toBeChecked()
  await again.getByRole('radio', { name: 'All my rooms' }).click()
  await again.getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => aliceScopes()).toEqual({})
  await expect(row).toContainText('All my rooms')
})
