// Settings › Bots (DECISION.md D946): the user creates bot accounts for their
// agents, gives an agent its token once, suspends, renames and deletes. The
// side service is answered here as it specifies it (GET /bots, POST /bots,
// PUT /bots/:id/name, POST and DELETE /bots/:id/agent, DELETE /bots/:id), with
// the Authorization header of the Twake SSO, which the stack lacks and
// `routeTwakeServices` answers. Written, not run: nightly (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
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

/** The bots of `alice` at the side service; `calls` lists what it received. */
async function serveBots(
  browser: Parameters<typeof signIn>[0]['browser'],
  bots: Bot[] = []
): Promise<{ bots: Bot[]; calls: string[] }> {
  const state = { bots, calls: [] as string[] }
  await browser.route(`${SIDE_SERVICE}/bots**`, route => {
    const { method, url } = route.request
    const path = new URL(url).pathname
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: CORS })
    state.calls.push(`${method} ${path}`)
    const id = decodeURIComponent(path.split('/')[2] ?? '')
    if (method === 'GET' && path === '/bots') {
      return route.fulfill({ status: 200, headers: CORS, json: state.bots })
    }
    if (method === 'POST' && path === '/bots') {
      const { slug, name } = JSON.parse(route.request.postData ?? '{}') as {
        slug: string
        name: string
      }
      const userId = `@bot.alice.${slug}:localhost`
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
          supervision: {
            accessToken: 'supervision-token',
            deviceId: 'SUPERVISION'
          }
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
  // « Bots » needs the Twake SSO (app.bots is built with it): answered here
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
  const server = await serveBots(browser)
  await openBots({ app, browser, screen })
  await expect(screen.getByText('You have no bots yet.')).toBeVisible()

  await screen.getByRole('button', { name: 'Create a bot' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Create a bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hermes Agent')
  // The identifier is never typed: only the name is asked, and the id shows
  await expect(dialog.getByRole('textbox', { name: 'Identifier' })).toHaveCount(
    0
  )
  await expect(
    dialog.getByText('@bot.alice.hermes-agent:localhost')
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Create' }).click()
  const row = screen.getByRole('listitem').filter({ hasText: 'Hermes Agent' })
  await expect(row).toBeVisible()
  await expect(row).toContainText('@bot.alice.hermes-agent:localhost')

  await row.getByRole('button', { name: 'Give the agent its token' }).click()
  const panel = screen.getByRole('region', { name: 'Agent token' })
  await expect(panel).toContainText(
    'MATRIX_USER_ID=@bot.alice.hermes-agent:localhost'
  )
  await expect(panel).toContainText('MATRIX_ACCESS_TOKEN=agent-token-')
  await expect(panel).toContainText('MATRIX_HOMESERVER=')
  await panel.getByRole('button', { name: 'Done' }).click()
  await expect(panel).toHaveCount(0)
  await expect(screen.getByText(/agent-token-/)).toHaveCount(0)

  await row.getByRole('button', { name: 'Delete' }).click()
  await screen
    .getByRole('dialog', { name: 'Delete this bot?' })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(row).toHaveCount(0)
  await expect
    .poll(() => server.calls)
    .toContain('DELETE /bots/@bot.alice.hermes-agent:localhost')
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

  await row.getByRole('button', { name: 'Rename' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Rename the bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Atlas 2')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(screen.getByText('Atlas 2')).toBeVisible()

  await screen
    .getByRole('listitem')
    .filter({ hasText: 'Atlas 2' })
    .getByRole('button', { name: 'Suspend' })
    .click()
  await expect(screen.getByRole('status')).toContainText(/suspended/i)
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

  await expect(
    screen.getByRole('button', { name: 'Create a bot' })
  ).toBeDisabled()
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

  await screen.getByRole('button', { name: 'Create a bot' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Create a bot' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Hermes')
  await dialog.getByRole('button', { name: 'Create' }).click()

  await expect(
    screen
      .getByRole('listitem')
      .filter({ hasText: '@bot.alice.hermes-2:localhost' })
  ).toBeVisible()
})
