import { type WebFixtures } from '@e2e-dev/web'
import { type TestFixtures, credentials, expect } from 'e2e'

import { findRoomId } from './rooms'
import { answerAsAssistant } from './sideService'

export type Fixtures = Pick<
  TestFixtures & WebFixtures,
  'app' | 'browser' | 'screen'
>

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
        'composer-choice-2',
        'align'
      ])
    )
    return true
  })
}

export async function seeNoAutoSignIn({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.addInitScript(() => {
    if (sessionStorage.getItem('e2e-no-auto-seeded') !== null) return
    sessionStorage.setItem('e2e-no-auto-seeded', '1')
    sessionStorage.setItem('twake-chat.no-auto-sign-in', '1')
  })
}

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

export async function signIn(
  fixtures: Fixtures,
  user = 'alice',
  {
    sections = false,
    isFirstVisit = false,
    isNotificationPrompt = false
  }: {
    isNotificationPrompt?: boolean
    isFirstVisit?: boolean
    sections?: boolean
  } = {}
): Promise<void> {
  const { app, screen, browser } = fixtures
  const account = credentials.user(user)
  await seeNoAutoSignIn(fixtures)
  await app.open('/')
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

export async function openChildProject({
  app,
  screen
}: Pick<Fixtures, 'app' | 'screen'>): Promise<void> {
  const roomId = await findRoomId('Child project 1')
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
}

export async function showRoomInfo({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('pane-title-button').click({ timeout: 30_000 })
}

export async function openRoomEdit(
  { screen }: Pick<Fixtures, 'screen'>,
  { toPermissions = false }: { toPermissions?: boolean } = {}
): Promise<void> {
  await screen.getByTestId('info-edit').click({ timeout: 30_000 })
  if (toPermissions) await screen.getByTestId('edit-assign-roles').click()
}

export async function userGoesAway({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    document.hasFocus = () => false
    window.dispatchEvent(new Event('blur'))
  })
}

export async function userComesBack({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    document.hasFocus = () => true
    window.dispatchEvent(new Event('focus'))
  })
}

export async function startCall({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('start-call').click({ timeout: 30_000 })
}

export async function openRoom(
  { screen }: Pick<Fixtures, 'screen'>,
  name: string
): Promise<void> {
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(name, { exact: true }) })
    .click({ timeout: 30_000 })
}

export async function bobIsTheAssistant(fixtures: Fixtures): Promise<void> {
  await answerAsAssistant(fixtures, {
    userId: '@bob:localhost',
    deviceId: 'BOB',
    masterKey: 'none'
  })
}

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

export async function untilUnlocked({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await expect(screen.getByTestId('unlocking')).toHaveCount(0)
}
