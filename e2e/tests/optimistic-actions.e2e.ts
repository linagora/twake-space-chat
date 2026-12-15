import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

// Actions that used to wait for the server before showing anything (bench of
// 2026-11-21, saturated Synapse: a deletion showed after 2.8 s, a notification
// level kept its old value and failed in silence). They show at once; a
// refusal undoes them and says so in a toast.

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const REDACT = '**/rooms/*/redact/**'
const PUSH_RULES = '**/pushrules/global/**'
const REFUSED = {
  status: 403,
  headers: { 'access-control-allow-origin': '*' },
  json: { errcode: 'M_FORBIDDEN', error: 'You are not allowed' }
}

/** A room open on a message the user just sent; the client runs in the page. */
async function openWithOwnMessage(
  fixtures: Fixtures,
  name: string,
  text: string
): Promise<void> {
  const { browser, screen } = fixtures
  await createRoom(name, 'Hello')
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page see its requests
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()
  const mine = screen.getByTestId('message').filter({ hasText: text })
  await expect(mine.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
}

async function deleteMessage(fixtures: Fixtures, text: string): Promise<void> {
  const { screen } = fixtures
  const mine = screen.getByTestId('message').filter({ hasText: text })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
}

test('a deleted message shows as deleted at once, before the server answers', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `delete at once ${stamp}`
  await openWithOwnMessage(
    { app, browser, screen },
    `Delete echo ${stamp}`,
    text
  )

  // The server holds the deletion until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(REDACT, async route => {
    await held
    await route.continue()
  })
  await deleteMessage({ app, browser, screen }, text)

  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toHaveCount(0, { timeout: 1_000 })
  await expect(screen.getByTestId('notice-deleted')).toContainText(
    'Message deleted',
    { timeout: 1_000 }
  )

  // Once the server has it, it stays deleted
  release()
  await new Promise(resolve => setTimeout(resolve, 3_000))
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toHaveCount(0)
  await expect(screen.getByTestId('notice-deleted')).toBeVisible()
})

test('a deletion the server refuses puts the message back and says so in a toast', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `stays after all ${stamp}`
  await openWithOwnMessage(
    { app, browser, screen },
    `Delete refused ${stamp}`,
    text
  )

  await browser.route(REDACT, async route => {
    if (route.request.method === 'OPTIONS') return route.continue()
    await new Promise(resolve => setTimeout(resolve, 1_500))
    await route.fulfill(REFUSED)
  })
  await deleteMessage({ app, browser, screen }, text)

  // Gone while the server thinks, back once it refused
  await expect(screen.getByTestId('notice-deleted')).toBeVisible({
    timeout: 1_000
  })
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('notice-deleted')).toHaveCount(0)
  await expect(
    screen.getByText('The action failed', { exact: false })
  ).toBeVisible()
  // A toast, never an alert in the confirmation dialog, which is closed
  await expect(screen.getByTestId('confirm-delete')).toHaveCount(0)
})

test('the notification level chosen shows at once, before the server answers', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Level echo ${stamp}`
  await createRoom(name, 'Hello')
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  // The server holds the push rules until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(PUSH_RULES, async route => {
    await held
    await route.continue()
  })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-mentions')).toHaveAttribute(
    'aria-checked',
    'true',
    { timeout: 1_000 }
  )
  await browser.keyboard.press('Escape')

  // Saved: it is still the level after the answer, and after a reload
  release()
  await new Promise(resolve => setTimeout(resolve, 3_000))
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-mentions')).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await browser.keyboard.press('Escape')
  await browser.reload()
  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-mentions')).toHaveAttribute(
    'aria-checked',
    'true',
    { timeout: 30_000 }
  )
  await browser.keyboard.press('Escape')
})

test('a notification level the server refuses goes back to the old one, with a toast', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Level refused ${stamp}`
  await createRoom(name, 'Hello')
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await browser.route(PUSH_RULES, async route => {
    const method = route.request.method
    // Only the writes are refused: nothing to delete is no failure (404)
    if (method !== 'PUT') return route.continue()
    await route.fulfill(REFUSED)
  })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-none').click()

  await expect(
    screen.getByText('The action failed', { exact: false })
  ).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-all')).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await expect(screen.getByTestId('level-none')).toHaveAttribute(
    'aria-checked',
    'false'
  )
  await browser.keyboard.press('Escape')
})
