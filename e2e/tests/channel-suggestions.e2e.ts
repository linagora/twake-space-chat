// The assistant of Twake listens to the channels that are not encrypted
// (D74): its membership shows it and is the switch. Bob stands for the
// listener, named in the well-known as the deployment does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoomEdit, showRoomInfo, signIn, type Fixtures } from './flows'
import { login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const WELL_KNOWN = `${HOMESERVER}/.well-known/matrix/client`
const LISTENER = '@bob:localhost'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type'
}

async function api(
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

async function listenerMembership(roomId: string): Promise<unknown> {
  const alice = await login('alice')
  const state = await api(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent(LISTENER)}`,
    alice
  )
  return state.membership
}

/** The well-known names the listener, whatever the stack says. */
async function nameListener({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  const wellKnown = (await (await fetch(WELL_KNOWN)).json()) as Record<
    string,
    Record<string, unknown>
  >
  await browser.route(WELL_KNOWN, route =>
    route.fulfill({
      status: 200,
      headers: cors,
      json: {
        ...wellKnown,
        'app.twake.chat': {
          ...wellKnown['app.twake.chat'],
          suggestions_user_id: LISTENER
        }
      }
    })
  )
}

test('the assistant listens to a new space and a channel of it, and its switch removes and invites it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await nameListener({ browser })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-space').click()
  await screen.getByTestId('create-name').fill(`Listen ${stamp}`)
  await screen.getByTestId('create-submit').click()
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  // On by default: the listener is invited, and the section says so. Its row
  // is checked, not « Invited »: a test beside that runs bob in the app
  // joins every invitation at once
  await expect(screen.getByTestId('edit-room')).toContainText(
    'Twake Assistant analyzes messages to suggest actions, such as scheduling meetings. It does not post messages.',
    { timeout: 30_000 }
  )
  await screen.getByTestId('edit-room-back').click()
  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: LISTENER })
  await expect(bob).toBeVisible({ timeout: 30_000 })

  // A channel of the space gets it too
  await screen.getByTestId('space-create-channel').click()
  await screen.getByTestId('create-name').fill(`Chan ${stamp}`)
  await screen.getByTestId('create-submit').click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Chan ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await showRoomInfo({ screen })
  await expect(
    screen.getByTestId('member').filter({ hasText: LISTENER })
  ).toBeVisible({ timeout: 30_000 })

  // Off: the listener is removed
  await openRoomEdit({ screen })
  const suggestions = screen.getByTestId('channel-suggestions')
  await expect(suggestions).toBeChecked()
  await expectNoAxeViolations(browser)
  await suggestions.click()
  await expect(suggestions).not.toBeChecked()
  await expect(screen.getByTestId('edit-room')).toContainText(
    'does not read the messages'
  )
  await screen.getByTestId('edit-room-back').click()
  await expect(
    screen.getByTestId('member').filter({ hasText: LISTENER })
  ).toHaveCount(0, { timeout: 30_000 })

  // On again: invited anew
  await screen.getByTestId('info-edit').click()
  await screen.getByTestId('channel-suggestions').click()
  await expect(screen.getByTestId('channel-suggestions')).toBeChecked()
  await screen.getByTestId('edit-room-back').click()
  await expect(
    screen.getByTestId('member').filter({ hasText: LISTENER })
  ).toBeVisible({ timeout: 30_000 })

  await browser.unroute(WELL_KNOWN)
})

test('turning the GIFs off leaves the assistant suggestions on', async ({
  app,
  browser,
  screen
}) => {
  const name = `Toggles ${String(Date.now())}`
  await nameListener({ browser })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('channel-suggestions')).toBeChecked({
    timeout: 30_000
  })
  await screen.getByTestId('channel-gifs').click()
  await expect(screen.getByTestId('channel-gifs')).not.toBeChecked()
  await expect(screen.getByTestId('channel-suggestions')).toBeChecked()
  await screen.getByTestId('edit-room-back').click()
  await expect(
    screen.getByTestId('member').filter({ hasText: LISTENER })
  ).toBeVisible({ timeout: 30_000 })

  await browser.unroute(WELL_KNOWN)
})

test('the listener has joined: its switch removes it without an error', async ({
  app,
  browser,
  screen
}) => {
  const name = `Joined ${String(Date.now())}`
  await nameListener({ browser })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  await showRoomInfo({ screen })
  const roomId = (await browser.url()).split('?')[0].split('/').pop() ?? ''
  const bobToken = await login('bob')
  for (let attempt = 0; attempt < 30; attempt++) {
    const joined = await api(
      'POST',
      `/_matrix/client/v3/join/${encodeURIComponent(decodeURIComponent(roomId))}`,
      bobToken,
      {}
    )
    if (!joined.errcode) break
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  await openRoomEdit({ screen })
  const suggestions = screen.getByTestId('channel-suggestions')
  await expect(suggestions).toBeChecked()
  await suggestions.click()
  await expect(suggestions).not.toBeChecked()
  await expect(screen.getByRole('alert')).toHaveCount(0)
  await browser.unroute(WELL_KNOWN)
})

test('a new group outside any space gets the listener too (D102)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Loose ${String(Date.now())}`
  await nameListener({ browser })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  await showRoomInfo({ screen })

  await expect(
    screen.getByTestId('member').filter({ hasText: LISTENER })
  ).toBeVisible({ timeout: 30_000 })
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('channel-suggestions')).toBeChecked()

  await browser.unroute(WELL_KNOWN)
})

test('an encrypted room of a space has no section about the assistant, and the invitation is not sent', async ({
  app,
  browser,
  screen
}) => {
  const name = `Secret ${String(Date.now())}`
  const alice = await login('alice')
  const spaceId = (
    await api('POST', '/_matrix/client/v3/createRoom', alice, {
      name: `Hold ${name}`,
      creation_content: { type: 'm.space' }
    })
  ).room_id as string
  const roomId = (
    await api('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      initial_state: [
        {
          type: 'm.room.encryption',
          state_key: '',
          content: { algorithm: 'm.megolm.v1.aes-sha2' }
        },
        {
          type: 'm.space.parent',
          state_key: spaceId,
          content: { via: ['localhost'], canonical: true }
        }
      ]
    })
  ).room_id as string
  await api(
    'PUT',
    `/_matrix/client/v3/rooms/${encodeURIComponent(spaceId)}/state/m.space.child/${encodeURIComponent(roomId)}`,
    alice,
    { via: ['localhost'] }
  )
  await nameListener({ browser })
  await signIn({ app, browser, screen })
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
    .click({ timeout: 30_000 })
  await showRoomInfo({ screen })

  await expect(screen.getByTestId('info-panel')).toContainText(name)
  await expect(screen.getByTestId('info-tab-members')).toBeVisible()
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('channel-suggestions')).toHaveCount(0)
  await expect(screen.getByTestId('edit-room')).not.toContainText(
    'Twake assistant'
  )
  expect(await listenerMembership(roomId)).toBeUndefined()

  await browser.unroute(WELL_KNOWN)
})
