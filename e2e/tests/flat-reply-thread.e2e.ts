import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReplies, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, a reply shows its recall line above the name, and the line goes to the quoted message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Flat reply ${stamp}`
  const quoted = `Who brings the cake ${stamp}`
  const answer = `I bring it ${stamp}`
  const roomId = await createRoom(room, `Flat reply start ${stamp}`)
  const quotedId = await bobSays(roomId, quoted)
  await bobReplies(roomId, quotedId, answer)
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom({ screen }, room)

  const row = screen.getByTestId('message').filter({ hasText: answer })
  await expect(row).toBeVisible({ timeout: 30_000 })
  const quote = row.getByTestId('message-quote')
  await expect(quote).toContainText(quoted, { timeout: 30_000 })
  const quoteBox = (await quote.boundingBox())!
  const headerBox = (await row.getByTestId('message-header').boundingBox())!
  expect(quoteBox.y + quoteBox.height).toBeLessThanOrEqual(headerBox.y + 1)
  expect(quoteBox.height).toBeGreaterThanOrEqual(24)

  await quote.click()
  await expect(browser).toHaveURL(/\?event=/)
  await expect(
    screen.getByTestId('message').filter({ hasText: quoted })
  ).toBeVisible()
})

test('with all bubbles on the left, the thread of a root is a button with its count, at the text edge, that opens the thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Flat thread ${stamp}`
  const rootText = `Flat thread root ${stamp}`
  const roomId = await createRoom(room, `Flat thread start ${stamp}`)
  const rootId = await bobSays(roomId, rootText)
  await bobSays(roomId, `Flat thread reply ${stamp}`, rootId)
  await bobSays(roomId, `Flat thread reply two ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom({ screen }, room)

  const row = screen.getByTestId('message').filter({ hasText: rootText })
  const card = row.getByTestId('thread-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText(/2 comments/)
  await expect(card).toContainText(/Last reply/)
  const cardBox = (await card.boundingBox())!
  const textBox = (await row.getByText(rootText).boundingBox())!
  const rowBox = (await row.boundingBox())!
  expect(Math.abs(cardBox.x - textBox.x)).toBeLessThanOrEqual(2)
  expect(cardBox.width).toBeLessThan(rowBox.width / 2)
  expect(cardBox.height).toBeGreaterThanOrEqual(32)

  await card.click()
  await expect(screen.getByRole('dialog', { name: 'Thread' })).toBeVisible()
})

test('on a phone the thread button of a root shows no last reply and stays on one line', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Flat thread phone ${stamp}`
  const rootText = `Flat thread phone root ${stamp}`
  const roomId = await createRoom(room, `Flat thread phone start ${stamp}`)
  const rootId = await bobSays(roomId, rootText)
  await bobSays(roomId, `Flat thread phone reply ${stamp}`, rootId)
  await browser.setViewport({ width: 360, height: 760 })
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom({ screen }, room)

  const row = screen.getByTestId('message').filter({ hasText: rootText })
  const card = row.getByTestId('thread-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText(/1 comment/)
  await expect(card.getByText(/Last reply/)).toBeHidden()
  const cardBox = (await card.boundingBox())!
  expect(cardBox.height).toBeLessThan(44)
})
