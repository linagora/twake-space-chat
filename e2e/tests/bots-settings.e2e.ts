import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { registerStranger } from './rooms'
import { SIDE_SERVICE } from './sideService'
import { routeTwakeServices } from './twakeServices'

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

interface Bot {
  userId: string
  name: string
}

interface Account {
  userId: string
  accessToken: string
  deviceId: string
}

// A real account of the stack: the supervision of a bot signs in with its
// token, and the server refuses a made-up one (« signed out by its server »),
// so the dialog of the token would never open.
async function realBotAccount(): Promise<Account> {
  const { strangerId, stranger } = await registerStranger('bot.alice.real')
  const whoami = (await (
    await fetch('http://127.0.0.1:8008/_matrix/client/v3/account/whoami', {
      headers: { authorization: `Bearer ${stranger}` }
    })
  ).json()) as { device_id: string }
  return {
    userId: strangerId,
    accessToken: stranger,
    deviceId: whoami.device_id
  }
}

async function serveBots(
  browser: Parameters<typeof signIn>[0]['browser'],
  bots: Bot[] = [],
  account?: Account
): Promise<{ bots: Bot[]; calls: string[] }> {
  const state = { bots, calls: [] as string[] }
  await browser.route(`${SIDE_SERVICE}/bots**`, route => {
    const { method, url } = route.request
    const path = new URL(url).pathname
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS })
    state.calls.push(`${method} ${decodeURIComponent(path)}`)
    const id = decodeURIComponent(path.split('/')[2] ?? '')
    if (method === 'GET' && path === '/bots') {
      return route.fulfill({ status: 200, headers: CORS, json: state.bots })
    }
    if (method === 'POST' && path === '/bots') {
      const { slug, name } = JSON.parse(route.request.postData ?? '{}') as {
        slug: string
        name: string
      }
      const userId = account?.userId ?? `@bot.alice.${slug}:localhost`
      if (state.bots.some(bot => bot.userId === userId)) {
        return route.fulfill({
          status: 409,
          headers: CORS,
          json: { errcode: 'M_USER_IN_USE', error: 'Taken' }
        })
      }
      state.bots.push({ userId, name })
      return route.fulfill({
        status: 201,
        headers: CORS,
        json: {
          userId,
          supervision: account
            ? { accessToken: account.accessToken, deviceId: account.deviceId }
            : { accessToken: 'supervision-token', deviceId: 'SUPERVISION' }
        }
      })
    }
    if (method === 'POST' && path.endsWith('/agent')) {
      return route.fulfill({
        status: 201,
        headers: CORS,
        json: {
          accessToken: `agent-token-${String(state.calls.length)}`,
          deviceId: 'AGENT'
        }
      })
    }
    if (method === 'PUT' && path.endsWith('/name')) {
      const { name } = JSON.parse(route.request.postData ?? '{}') as {
        name: string
      }
      const bot = state.bots.find(candidate => candidate.userId === id)
      if (bot) bot.name = name
    }
    if (method === 'DELETE' && !path.endsWith('/agent')) {
      state.bots = state.bots.filter(bot => bot.userId !== id)
    }
    return route.fulfill({ status: 204, headers: CORS })
  })
  return new Proxy(state, {
    get: (target, key) => target[key as keyof typeof target]
  })
}

async function openBots({
  app,
  browser,
  screen
}: Parameters<typeof signIn>[0]): Promise<void> {
  await routeTwakeServices(browser)
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-bots')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-bots').click()
}

test('a user creates a bot, gives its agent the token once, then deletes the bot', async ({
  app,
  browser,
  screen
}) => {
  const account = await realBotAccount()
  const server = await serveBots(browser, [], account)
  await openBots({ app, browser, screen })
  await expect(screen.getByText('You have no bots yet.')).toBeVisible()

  await screen.getByRole('button', { name: 'New bot' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Create a bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hermes Agent')
  await expect(dialog.getByRole('textbox', { name: 'Identifier' })).toHaveCount(
    0
  )
  await expect(
    dialog.getByText('@bot.alice.hermes-agent:localhost')
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Create' }).click()

  // The new bot gets its token at once, in a dialog, shown this once
  const panel = screen.getByRole('dialog', {
    name: 'Connect “Hermes Agent” to your agent'
  })
  await expect(panel.getByRole('tab', { name: '.env file' })).toBeVisible()
  await expect(panel).toContainText(`MATRIX_USER_ID=${account.userId}`)
  await expect(panel).toContainText('MATRIX_ACCESS_TOKEN=agent-token-')
  await expect(panel).toContainText('MATRIX_HOMESERVER=')
  await panel.getByRole('tab', { name: 'Token only' }).click()
  await expect(panel.getByRole('button', { name: 'Copy' })).toHaveCount(1)
  await panel.getByRole('button', { name: "I've copied it" }).click()
  await expect(panel).toHaveCount(0)
  await expect(screen.getByText(/agent-token-/)).toHaveCount(0)

  const row = screen.getByRole('listitem').filter({ hasText: 'Hermes Agent' })
  await expect(row).toBeVisible()
  await expect(row).toContainText(account.userId)
  await expect(row).toContainText('All my rooms')

  await row
    .getByRole('button', { name: 'More actions for Hermes Agent' })
    .click()
  await screen.getByRole('menuitem', { name: /^Delete bot/ }).click()
  await screen
    .getByRole('dialog', { name: 'Delete this bot?' })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(row).toHaveCount(0)
  await expect
    .poll(() => server.calls)
    .toContain(`DELETE /bots/${account.userId}`)
})

test('a user renames a bot and suspends its agent', async ({
  app,
  browser,
  screen
}) => {
  const server = await serveBots(browser, [
    { userId: '@bot.alice.atlas:localhost', name: 'Atlas' }
  ])
  await openBots({ app, browser, screen })
  const row = screen.getByRole('listitem').filter({ hasText: 'Atlas' })

  await row.getByRole('button', { name: 'More actions for Atlas' }).click()
  await screen.getByRole('menuitem', { name: /^Rename/ }).click()
  const dialog = screen.getByRole('dialog', { name: 'Rename the bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Atlas 2')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(screen.getByText('Atlas 2')).toBeVisible()

  await screen
    .getByRole('listitem')
    .filter({ hasText: 'Atlas 2' })
    .getByRole('button', { name: 'More actions for Atlas 2' })
    .click()
  await screen.getByRole('menuitem', { name: /^Suspend/ }).click()
  await expect(screen.getByTestId('bots-notice')).toContainText(/suspended/i)
  await expect
    .poll(() => server.calls)
    .toContain('DELETE /bots/@bot.alice.atlas:localhost/agent')
})

test('the Create button is disabled at 5 bots, with its reason', async ({
  app,
  browser,
  screen
}) => {
  await serveBots(
    browser,
    ['a1', 'b2', 'c3', 'd4', 'e5'].map(slug => ({
      userId: `@bot.alice.${slug}:localhost`,
      name: `Bot ${slug}`
    }))
  )
  await openBots({ app, browser, screen })

  await expect(screen.getByRole('button', { name: 'New bot' })).toBeDisabled()
  await expect(
    screen.getByText(
      'You can have 5 bots at most. Delete one to create another.'
    )
  ).toBeVisible()
})

test('the settings offer no Bots where the deployment has none', async ({
  app,
  browser,
  screen
}) => {
  await browser.route(`${SIDE_SERVICE}/bots**`, route =>
    route.request.method === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill({
          status: 404,
          headers: CORS,
          json: { errcode: 'M_NOT_FOUND', error: 'Not found' }
        })
  )
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()

  await expect(screen.getByTestId('open-notifications')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('open-bots')).toHaveCount(0)
})

test('a bot whose identifier is taken gets the next one, with no field to fill', async ({
  app,
  browser,
  screen
}) => {
  await serveBots(browser, [
    { userId: '@bot.alice.hermes:localhost', name: 'Hermes' }
  ])
  await openBots({ app, browser, screen })

  await screen.getByRole('button', { name: 'New bot' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Create a bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hermes')
  await dialog.getByRole('button', { name: 'Create' }).click()

  await expect(
    screen
      .getByRole('listitem')
      .filter({ hasText: '@bot.alice.hermes-2:localhost' })
  ).toBeVisible()
})

test('the settings offer no Bots, and show no error, where the gateway does not route /bots', async ({
  app,
  browser,
  screen
}) => {
  let asked = false
  await browser.route(`${SIDE_SERVICE}/bots**`, route => {
    asked ||= route.request.headers.authorization !== undefined
    // Without an allow-origin header, route.fulfill adds a permissive one and
    // the 404 becomes readable: a foreign one keeps it unreadable, as the
    // gateway's is, while a no-cors request still resolves.
    return route.fulfill({
      status: 404,
      headers: { 'access-control-allow-origin': 'http://gateway.invalid' },
      body: '404 page not found'
    })
  })
  await routeTwakeServices(browser)
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-notifications')).toBeVisible({
    timeout: 30_000
  })
  await expect.poll(() => asked, { timeout: 30_000 }).toBe(true)

  // The entry shows while the answer is pending, so its absence follows it
  await expect(screen.getByTestId('open-bots')).toHaveCount(0)
  await expect(screen.getByText('Your bots could not be loaded.')).toHaveCount(
    0
  )
  // A readable 404 would hide the entry too: the fake must stay unreadable
  expect(
    await browser.evaluate(
      url =>
        fetch(url).then(
          () => 'readable',
          (error: unknown) => (error as Error).name
        ),
      `${SIDE_SERVICE}/bots`
    )
  ).toBe('TypeError')
})
