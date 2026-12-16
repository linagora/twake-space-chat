// D952: the owner of a space lets its members add their channels
// (m.space.child at users_default in the power levels of the space); a member
// who administers their own channel then moves it into the space.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoomEdit, showRoomInfo, signIn } from './flows'
import { login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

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

const stateUrl = (roomId: string, type: string, key = ''): string =>
  `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(key)}`

async function aliceSpaceWithBob(
  name: string
): Promise<{ spaceId: string; alice: string; bob: string }> {
  const alice = await login('alice')
  const bob = await login('bob')
  const { room_id: spaceId } = (await api(
    'POST',
    '/_matrix/client/v3/createRoom',
    alice,
    { name, creation_content: { type: 'm.space' } }
  )) as { room_id: string }
  await api(
    'POST',
    `/_matrix/client/v3/rooms/${encodeURIComponent(spaceId)}/invite`,
    alice,
    { user_id: '@bob:localhost' }
  )
  await api(
    'POST',
    `/_matrix/client/v3/join/${encodeURIComponent(spaceId)}`,
    bob,
    {}
  )
  return { spaceId, alice, bob }
}

const powerLevels = (spaceId: string, token: string) =>
  api('GET', stateUrl(spaceId, 'm.room.power_levels'), token) as Promise<{
    events?: Record<string, number>
    users_default?: number
  }>

test('the owner of a space turns on « Members can add channels », then off', async ({
  app,
  browser,
  screen
}) => {
  const space = `Add channels ${String(Date.now())}`
  const { spaceId, alice } = await aliceSpaceWithBob(space)

  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(spaceId)}`)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  const toggle = screen.getByTestId('space-members-add-channels')
  await expect(toggle).not.toBeChecked({ timeout: 30_000 })
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect
    .poll(async () => {
      const levels = await powerLevels(spaceId, alice)
      return levels.events?.['m.space.child'] === (levels.users_default ?? 0)
    })
    .toBe(true)
  await expectNoAxeViolations(browser)

  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect
    .poll(async () => (await powerLevels(spaceId, alice)).events)
    .not.toHaveProperty('m.space.child')
})

test('a member who administers their channel moves it into a space whose members add channels', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Members add ${stamp}`
  const channel = `Bob channel ${stamp}`
  const { spaceId, alice, bob } = await aliceSpaceWithBob(space)
  const { room_id: channelId } = (await api(
    'POST',
    '/_matrix/client/v3/createRoom',
    bob,
    { name: channel }
  )) as { room_id: string }

  await signIn({ app, browser, screen }, 'bob')
  await app.open(`/rooms/${encodeURIComponent(channelId)}`)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  // Off: the space is not offered to a member
  await screen.getByRole('button', { name: 'Move to a Space' }).click()
  const closed = screen.getByRole('dialog', { name: 'Move to a Space' })
  await expect(closed.getByRole('treeitem', { name: 'No space' })).toBeVisible()
  await expect(closed.getByRole('treeitem', { name: space })).toHaveCount(0)
  await browser.keyboard.press('Escape')

  // The owner turns it on (as the switch does)
  const levels = await powerLevels(spaceId, alice)
  await api('PUT', stateUrl(spaceId, 'm.room.power_levels'), alice, {
    ...levels,
    events: { ...levels.events, 'm.space.child': levels.users_default ?? 0 }
  })

  await screen.getByRole('button', { name: 'Move to a Space' }).click()
  const dialog = screen.getByRole('dialog', { name: 'Move to a Space' })
  await expect(dialog.getByRole('treeitem', { name: space })).toBeVisible({
    timeout: 30_000
  })
  await dialog.getByRole('treeitem', { name: space }).click()

  await expect(async () => {
    expect(
      (await api('GET', stateUrl(spaceId, 'm.space.child', channelId), bob)).via
    ).toEqual(['localhost'])
    expect(
      (await api('GET', stateUrl(channelId, 'm.space.parent', spaceId), bob))
        .canonical
    ).toBe(true)
  }).toPass({ timeout: 30_000 })
})
