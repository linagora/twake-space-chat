import { type test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { findRoomId } from './rooms'

export type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/** As if the dialog of the first visit (Dxxx) had been closed already. */
export async function skipPersonalization({
  browser
}: Fixtures): Promise<void> {
  await browser.evaluate(() => {
    localStorage.setItem('twake-chat.personalized', '1')
    return true
  })
}

// Needs the stack of docker/ (scripts/start.sh) and its demo data
export async function signIn(
  fixtures: Fixtures,
  user = 'alice',
  {
    rings = false,
    sections = false,
    isFirstVisit = false
  }: {
    rings?: boolean
    /** The dialog of the first visit shows (Dxxx). */
    isFirstVisit?: boolean
    /** The room list by kind under titles, not the Figma list (D190). */
    sections?: boolean
  } = {}
): Promise<void> {
  const { app, screen, browser } = fixtures
  const account = credentials.user(user)
  await app.open('/')
  // The dialog of the first visit (Dxxx) would cover the screen
  if (isFirstVisit) {
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.personalized')
      return true
    })
  } else {
    await skipPersonalization(fixtures)
  }
  // A call of another test rings every device of the account, and its
  // window covers the screen: « Do not disturb » on this device, unless
  // the test is about rings. Read when the page loads, after the SSO.
  if (!rings || sections) {
    await browser.evaluate(
      (display: string) => {
        localStorage.setItem('twake-chat.display', display)
        return true
      },
      JSON.stringify({
        ...(!rings && { doNotDisturb: true }),
        ...(sections && { roomOrder: 'sections' })
      })
    )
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

/** « Edit » of the info of the open room, then its « Permissions » when asked (D236). */
export async function openRoomEdit(
  { screen }: Fixtures,
  { toPermissions = false }: { toPermissions?: boolean } = {}
): Promise<void> {
  await screen.getByTestId('info-edit').click({ timeout: 30_000 })
  if (toPermissions) await screen.getByTestId('edit-assign-roles').click()
}

/** Starts the call of the open room: the entry is in the « … » menu of the header (D186). */
export async function startCall({ screen }: Fixtures): Promise<void> {
  await screen.getByTestId('header-more').click({ timeout: 30_000 })
  await screen.getByTestId('menu-video-call').click()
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
