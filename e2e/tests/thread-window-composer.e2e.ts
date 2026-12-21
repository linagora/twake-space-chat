import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function openThreadWindow(
  fixtures: Fixtures,
  room: string,
  reply: string
): Promise<void> {
  const { browser, screen } = fixtures
  await browser.setViewport({ width: 1280, height: 800 })
  await signIn(fixtures)
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  await expect(screen.getByRole('dialog', { name: 'Thread' })).toContainText(
    reply,
    { timeout: 30_000 }
  )
}

test('the composer of a thread window is the phone one on a wide page: one row, then the tools once the field is used', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread phone composer ${stamp}`
  const reply = `Phone composer reply ${stamp}`
  await createRoom(room, `Phone composer root ${stamp}`, [reply])
  await openThreadWindow({ app, browser, screen }, room, reply)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const tools = threadWindow.getByTestId('composer-emoji')
  const field = threadWindow.getByTestId('composer-input')

  await expect(threadWindow.getByTestId('composer-attach')).toBeVisible()
  await expect(field).toBeFocused()
  await expect(tools).toHaveCount(0)
  await expect(
    threadWindow.getByTestId('composer-formatting-toggle')
  ).toHaveCount(0)
  await expect(threadWindow.getByTestId('scribe-toggle')).toHaveCount(0)

  await field.click()
  await expect(tools).toBeVisible({ timeout: 300 })
  await expect(
    threadWindow.getByTestId('composer-formatting-toggle')
  ).toBeVisible()

  await threadWindow.getByRole('heading').first().click()
  await expect(tools).toHaveCount(0)
})

test('the opening focus of a thread window keeps one row, typing then expands it and the text keeps it open', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread phone typing ${stamp}`
  const reply = `Phone typing reply ${stamp}`
  await createRoom(room, `Phone typing root ${stamp}`, [reply])
  await openThreadWindow({ app, browser, screen }, room, reply)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const tools = threadWindow.getByTestId('composer-emoji')
  const field = threadWindow.getByTestId('composer-input')
  await expect(field).toBeFocused()
  await expect(tools).toHaveCount(0)

  await browser.keyboard.type('draft')
  await expect(tools).toBeVisible()

  await threadWindow.getByRole('heading').first().click()
  await expect(field).toHaveText(`draft`)
  await expect(tools).toBeVisible()
})

test('tabbing from the opening focus to « + » expands the composer of a thread window', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread phone tab ${stamp}`
  const reply = `Phone tab reply ${stamp}`
  await createRoom(room, `Phone tab root ${stamp}`, [reply])
  await openThreadWindow({ app, browser, screen }, room, reply)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow.getByTestId('composer-input')).toBeFocused()
  await expect(threadWindow.getByTestId('composer-emoji')).toHaveCount(0)

  await browser.keyboard.press('Shift+Tab')

  await expect(threadWindow.getByTestId('composer-attach')).toBeFocused()
  await expect(threadWindow.getByTestId('composer-emoji')).toBeVisible()
})

test('a click on a message control of the thread is not lost to the composer folding, which waits for the release', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread phone press ${stamp}`
  const reply = `Phone press reply ${stamp}`
  await createRoom(room, `Phone press root ${stamp}`, [reply])
  await openThreadWindow({ app, browser, screen }, room, reply)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const tools = threadWindow.getByTestId('composer-emoji')
  await threadWindow.getByTestId('composer-input').click()
  await expect(tools).toBeVisible()

  const message = threadWindow.getByTestId('message').filter({ hasText: reply })
  await message.getByTestId('message-hover').hover()
  await message
    .getByTestId('message-hover-reactions')
    .getByRole('button', { name: 'React with 😮' })
    .click()

  await expect(message.getByTestId('reaction')).toContainText('😮', {
    timeout: 30_000
  })
  await expect(tools).toHaveCount(0)
})
