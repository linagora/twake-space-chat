import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, userComesBack, userGoesAway } from './flows'
import { aliceThreadReceipt, bobSays, createRoom } from './rooms'
import { SPACE_PAGE, spacePage } from './space'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a room open without the focus reads nothing until the user is back', async ({
  app,
  browser,
  screen
}) => {
  const name = `Away ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before leaving')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText('Before leaving')

  await userGoesAway({ browser })

  const eventId = await bobSays(roomId, 'While you were away')
  await expect(screen.getByTestId('timeline')).toContainText(
    'While you were away'
  )
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveCount(1)
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, eventId)).toBeNull()
  await expect(row.getByTestId('unread-badge')).toHaveCount(1)

  await userComesBack({ browser })

  await expect
    .poll(() => aliceThreadReceipt(roomId, eventId), { timeout: 15_000 })
    .toBe('main')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})

test('in Twake Space, using the frame reads, the focus staying in the page of Space', async ({
  app,
  browser,
  screen
}) => {
  const name = `Framed away ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before Space')
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText('Before Space', {
    timeout: 30_000
  })

  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )?.contentWindow
    if (!frame) throw new Error('No frame')
    frame.document.hasFocus = () => false
    frame.dispatchEvent(new Event('blur'))
  })

  const eventId = await bobSays(roomId, 'Seen from afar')
  await expect(chat.getByTestId('timeline')).toContainText('Seen from afar')
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, eventId)).toBeNull()

  await chat.getByTestId('timeline').hover()

  await expect
    .poll(() => aliceThreadReceipt(roomId, eventId), { timeout: 15_000 })
    .toBe('main')

  await screen.getByRole('heading', { name: 'Space' }).hover()
  const afterLeaving = await bobSays(roomId, 'Written after leaving')
  await expect(chat.getByTestId('timeline')).toContainText(
    'Written after leaving'
  )
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, afterLeaving)).toBeNull()
})

test('in Twake Space, leaving by a click for a tab it hides reads nothing', async ({
  app,
  browser,
  screen
}) => {
  const name = `Framed hidden ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before hiding')
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText('Before hiding', {
    timeout: 30_000
  })
  await chat.getByTestId('composer-input').click()

  await screen.getByRole('heading', { name: 'Space' }).click()
  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )
    if (!frame) throw new Error('No frame')
    frame.style.visibility = 'hidden'
    frame.style.pointerEvents = 'none'
    frame.inert = true
  })

  const eventId = await bobSays(roomId, 'Written behind another tab')
  await expect(chat.getByText('Written behind another tab')).toHaveCount(1)
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, eventId)).toBeNull()
})
