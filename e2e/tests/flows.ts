import { type test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { findRoomId } from './rooms'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

// Needs the stack of docker/ (scripts/start.sh) and its demo data
export async function signIn(
  { app, screen, browser }: Fixtures,
  user = 'alice',
  { rings = false }: { rings?: boolean } = {}
): Promise<void> {
  const account = credentials.user(user)
  await app.open('/')
  // A call of another test rings every device of the account, and its
  // window covers the screen: « Do not disturb » on this device, unless
  // the test is about rings. Read when the page loads, after the SSO.
  if (!rings) {
    await browser.evaluate(() => {
      localStorage.setItem(
        'twake-chat.display',
        JSON.stringify({ doNotDisturb: true })
      )
      return true
    })
  }
  await screen.getByTestId('sign-in').click()
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
}

/**
 * « Child project 1 » of the demo data (scripts/seed.mjs), by its link: it
 * is only read; a test that writes opens a room of its own (`createRoom`).
 */
export async function openChildProject({
  app,
  screen
}: Fixtures): Promise<void> {
  const roomId = await findRoomId('Child project 1')
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
}

/**
 * The info of the open room: it stays closed until a press on the header
 * (its avatar, its name), and takes the place of the conversation (D75).
 */
export async function showRoomInfo({ screen }: Fixtures): Promise<void> {
  await screen.getByTestId('pane-title-button').click({ timeout: 30_000 })
}

export async function openRoom(
  { screen }: Fixtures,
  name: string
): Promise<void> {
  // The whole name: « Perf 5000 » must not open « Perf 5000 encrypted »
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
    .click({ timeout: 30_000 })
}

/** Bob plays the assistant of alice: ToM, answered here, says so (D27). */
export async function bobIsTheAssistant({ browser }: Fixtures): Promise<void> {
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'POST'
      },
      json: { userId: '@bob:localhost', deviceId: 'BOB', masterKey: 'none' }
    })
  )
}

/**
 * Opens the Activity screen in place, without a reload (the page would sign
 * in again): the room list has no row for it any more (Dxxx), the bottom bar
 * is the way in.
 */
export async function openActivity({
  browser,
  screen
}: Fixtures): Promise<void> {
  // Signed in first: the room list is there
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    history.pushState({}, '', '/activity')
    dispatchEvent(new PopStateEvent('popstate'))
    return true
  })
}
