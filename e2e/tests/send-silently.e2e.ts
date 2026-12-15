import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, lastContentAs, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// #1185 (PR A), D714: a right click, a long press or Shift+F10 on Send opens
// a menu with « Send without sound »; the message goes out marked
// `app.twake.chat.silent: true`.
test('alice sends a message without sound from the menu of Send', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Silent send ${stamp}`
  const text = `quiet ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const send = screen.getByTestId('composer-send')
  // Nothing to send: no menu
  await send.click({ button: 'right', force: true })
  await expect(screen.getByTestId('composer-send-silently')).toHaveCount(0)

  await screen.getByTestId('composer-input').fill(text)
  await send.click({ button: 'right' })
  const entry = screen.getByTestId('composer-send-silently')
  await expect(entry).toBeVisible()
  await expect(entry).toHaveText('Send without sound')
  await entry.click()

  await expect(entry).toHaveCount(0)
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-input')).toHaveText('')
  const content = await lastContentAs(await login('alice'), roomId)
  expect(content.body).toBe(text)
  expect(content['app.twake.chat.silent']).toBe(true)
})

test('a plain click on Send still sends with the sound, no mark', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Loud send ${stamp}`
  const text = `loud ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-send-silently')).toHaveCount(0)
  const content = await lastContentAs(await login('alice'), roomId)
  expect(content.body).toBe(text)
  expect(content['app.twake.chat.silent']).toBeUndefined()
})

test('the menu of Send opens from the keyboard, and Escape closes it without sending', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Silent keys ${stamp}`
  const text = `by keys ${stamp}`
  await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').focus()
  await browser.keyboard.press('Shift+F10')
  const entry = screen.getByTestId('composer-send-silently')
  await expect(entry).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(entry).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveText(text)
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toHaveCount(0)

  // The menu key does the same
  await screen.getByTestId('composer-send').focus()
  await browser.keyboard.press('ContextMenu')
  await expect(entry).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(entry).toHaveCount(0)
})

test('a reply in a thread offers no menu on Send', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Silent thread ${stamp}`
  const root = `Thread root ${stamp}`
  await createRoom(name, root)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: root })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-start-thread').click()
  const panel = screen.getByTestId('thread-panel')
  await panel.getByTestId('composer-input').fill(`reply ${stamp}`)
  await panel.getByTestId('composer-send').click({ button: 'right' })

  await expect(screen.getByTestId('composer-send-silently')).toHaveCount(0)
})
