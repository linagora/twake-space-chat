import { type WebFixtures } from '@e2e-dev/web'
import { type TestFixtures, credentials, expect } from 'e2e'

import { findRoomId } from './rooms'
import { answerAsAssistant } from './sideService'

/**
 * What the helpers of the suite read. A test names these three in its first
 * parameter (the runner sets up only the fixtures a test destructures there),
 * then hands the helper the object it destructured.
 */
export type Fixtures = Pick<
  TestFixtures & WebFixtures,
  'app' | 'browser' | 'screen'
>

/**
 * As if the dialog of the first visit (D261) had been closed already, every
 * step of it seen: the browser keeps the ids of the steps seen. A bare `'1'`
 * is the first release's mark, which leaves the steps added since to show.
 */
export async function skipPersonalization({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.personalized',
      JSON.stringify([
        'density',
        'order',
        'theme',
        'seen-style',
        'composer-choice',
        'align'
      ])
    )
    return true
  })
}

/**
 * Opens the app as a visitor signed out on purpose, whose flag is set before
 * the page loads, once per tab: a first visit goes straight to the SSO
 * otherwise, and what the test sets on the app's origin would land on the
 * login page of the identity provider. Call it before `app.open`.
 */
export async function seeNoAutoSignIn({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.addInitScript(() => {
    if (sessionStorage.getItem('e2e-no-auto-seeded') !== null) return
    sessionStorage.setItem('e2e-no-auto-seeded', '1')
    sessionStorage.setItem('twake-chat.no-auto-sign-in', '1')
  })
}

/**
 * A visitor with no session goes straight to the SSO, without the welcome
 * page; one signed out on purpose (flag `twake-chat.no-auto-sign-in`) sees
 * its button. Either way the login form of the identity provider comes next.
 */
export async function reachSsoLogin({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (
      await screen
        .getByLabel('Email Address')
        .isVisible()
        .catch(() => false)
    ) {
      return
    }
    if (
      await screen
        .getByTestId('sign-in')
        .isVisible()
        .catch(() => false)
    ) {
      await screen.getByTestId('sign-in').click()
      return
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  await expect(screen.getByLabel('Email Address')).toBeVisible()
}

// Needs the stack of docker/ (scripts/start.sh) and its demo data
export async function signIn(
  fixtures: Fixtures,
  user = 'alice',
  {
    sections = false,
    isFirstVisit = false,
    isNotificationPrompt = false
  }: {
    /** The arrival dialog of notifications shows; else it is snoozed, as it would cover the screen. */
    isNotificationPrompt?: boolean
    /** The dialog of the first visit shows (D261). */
    isFirstVisit?: boolean
    /** The room list by kind under titles, not the Figma list (D190). */
    sections?: boolean
  } = {}
): Promise<void> {
  const { app, screen, browser } = fixtures
  const account = credentials.user(user)
  await seeNoAutoSignIn(fixtures)
  await app.open('/')
  // The dialog of the first visit (D261) would cover the screen
  if (isFirstVisit) {
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.personalized')
      return true
    })
  } else {
    await skipPersonalization(fixtures)
  }
  if (!isNotificationPrompt) {
    await browser.evaluate(() => {
      localStorage.setItem(
        'twake-chat.notification-prompt-snoozed',
        String(Date.now() + 30 * 24 * 60 * 60 * 1000)
      )
      return true
    })
  }
  // « Do not disturb » is the master push rule of the account (D652), not a
  // choice of this device: nothing here silences the rings. Accepted risk: a
  // call of another test, run at the same time, rings every session of alice
  // and its window covers the screen. If the nightly shows it, the callee of
  // those tests moves to an account of its own. The tests that switch the
  // rule sign in as erin (the serial group of do-not-disturb.e2e.ts).
  // Read when the page loads, after the SSO.
  if (sections) {
    await browser.evaluate(() => {
      localStorage.setItem(
        'twake-chat.display',
        JSON.stringify({ roomOrder: 'sections' })
      )
      return true
    })
  }
  await reachSsoLogin(fixtures)
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
}

/**
 * `user` signed in, whether this browser already is (a serial group) or not.
 * Opens the app either way.
 */
export async function signedIn(
  fixtures: Fixtures,
  user = 'alice'
): Promise<void> {
  const { app, screen } = fixtures
  await app.open('/')
  const deadline = Date.now() + 30_000
  let isSignedIn = false
  while (Date.now() < deadline) {
    if (
      await screen
        .getByTestId('room-list')
        .isVisible()
        .catch(() => false)
    ) {
      isSignedIn = true
      break
    }
    if (
      (await screen
        .getByTestId('sign-in')
        .isVisible()
        .catch(() => false)) ||
      (await screen
        .getByLabel('Email Address')
        .isVisible()
        .catch(() => false))
    ) {
      await signIn(fixtures, user)
      break
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  if (!isSignedIn) {
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 120_000
    })
  }
}

/**
 * « Child project 1 » of the demo data (scripts/seed.mjs), by its link: it
 * is only read; a test that writes opens a room of its own (`createRoom`).
 */
export async function openChildProject({
  app,
  screen
}: Pick<Fixtures, 'app' | 'screen'>): Promise<void> {
  const roomId = await findRoomId('Child project 1')
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
}

/**
 * The info of the open room: it stays closed until a press on the header
 * (its avatar, its name), and takes the place of the conversation (D75).
 */
export async function showRoomInfo({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('pane-title-button').click({ timeout: 30_000 })
}

/** « Edit » of the info of the open room, then its « Permissions » when asked (D236). */
export async function openRoomEdit(
  { screen }: Pick<Fixtures, 'screen'>,
  { toPermissions = false }: { toPermissions?: boolean } = {}
): Promise<void> {
  await screen.getByTestId('info-edit').click({ timeout: 30_000 })
  if (toPermissions) await screen.getByTestId('edit-assign-roles').click()
}

/**
 * The user goes to another window. Playwright keeps every page focused, so
 * the page is told, as a window left behind sees it (D558).
 */
export async function userGoesAway({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    document.hasFocus = () => false
    window.dispatchEvent(new Event('blur'))
  })
}

/** The user is back on the page, where a room on screen reads (D558). */
export async function userComesBack({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    document.hasFocus = () => true
    window.dispatchEvent(new Event('focus'))
  })
}

/** Starts the call of the open room: its button left of the search (D315). */
export async function startCall({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('start-call').click({ timeout: 30_000 })
}

export async function openRoom(
  { screen }: Pick<Fixtures, 'screen'>,
  name: string
): Promise<void> {
  // The whole name: « Perf 5000 » must not open « Perf 5000 encrypted »
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
    .click({ timeout: 30_000 })
}

/** Bob plays the assistant of alice: the harness, answered here, says so. */
export async function bobIsTheAssistant(fixtures: Fixtures): Promise<void> {
  await answerAsAssistant(fixtures, {
    userId: '@bob:localhost',
    deviceId: 'BOB',
    masterKey: 'none'
  })
}

/**
 * A login token of alice from the whole SSO of Synapse, in the page: the
 * identity provider of the stack (Dex) keeps no session, so a frame can
 * never sign in silently there. The tests below hand this token over as an
 * identity provider with a session would, through the SSO of Synapse.
 */
export async function aliceLoginToken({
  browser,
  screen
}: Pick<Fixtures, 'browser' | 'screen'>): Promise<string> {
  const account = credentials.user('alice')
  const back = `${process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'}/embed/callback?state=e2e`
  await browser.goto(
    `http://127.0.0.1:8008/_matrix/client/v3/login/sso/redirect/oidc-twake?redirectUrl=${encodeURIComponent(back)}`
  )
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
  await browser.waitForURL(/loginToken=/, { timeout: 30_000 })
  return new URL(await browser.url()).searchParams.get('loginToken') ?? ''
}

/**
 * The computed `property` of the first element `selector` matches, '' when
 * none does: the runner has no toHaveCSS.
 */
export function cssOf(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string,
  property: string
): Promise<string> {
  return browser.evaluate(
    ([css, name]) => {
      const element = document.querySelector(css)
      return element ? getComputedStyle(element).getPropertyValue(name) : ''
    },
    [selector, property]
  )
}

/**
 * Waits until the new device of the test is unlocked from the key at ToM:
 * the notice that says so sits above the list meanwhile, 50 px tall, and
 * moves what a test of the layout measures.
 */
export async function untilUnlocked({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await expect(screen.getByTestId('unlocking')).toHaveCount(0)
}
