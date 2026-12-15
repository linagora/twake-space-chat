// Clément, 2026-11-26 (« option A »): a link to a message (« Copy message link »,
// D157) shows as a quote card of the linked message, sender, room, date and
// text, in place of the link when the message is only the link, under the
// text otherwise. A click opens the message. A deleted message says so; one
// the reader cannot read gives no card and the link stays. In an encrypted
// room too. Written for the nightly run, not run by hand (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, untilUnlocked } from './flows'
import { bobDeletes, bobSays, createRoom } from './rooms'

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'

/** As « Copy message link » writes it. */
const linkTo = (roomId: string, eventId: string): string =>
  `${APP}/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a link to a message shows as a card of that message, and a click on it opens the message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const source = `Card source ${stamp}`
  const here = `Card here ${stamp}`
  const sourceId = await createRoom(source, `Start ${stamp}`)
  const linkedId = await bobSays(sourceId, `the quoted one ${stamp}`)
  const hereId = await createRoom(here, `Hello ${stamp}`)
  const link = linkTo(sourceId, linkedId)
  await bobSays(hereId, link)
  await bobSays(hereId, `read ${link} before noon ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  // Two messages link it: each has its card
  const cards = screen.getByTestId('linked-message')
  await expect(cards).toHaveCount(2, { timeout: 30_000 })
  await expect(cards.first()).toContainText(`the quoted one ${stamp}`)
  await expect(cards.first()).toContainText(source)
  await expect(cards.first()).toContainText(/bob/i)

  // In a longer text, the text and its link stay, the card with them
  const longer = screen
    .getByTestId('message')
    .filter({ hasText: `before noon ${stamp}` })
  await expect(longer).toContainText('/rooms/')
  await expect(longer.getByTestId('linked-message')).toHaveCount(1)
  // The message that is only the link: the card, and no address
  await expect(
    screen.getByTestId('message').filter({ hasText: '/rooms/' })
  ).toHaveCount(1)
  await expectNoAxeViolations(browser)

  await cards.first().click()

  await expect
    .poll(async () => (await browser.url()).includes('event='))
    .toBe(true)
  await expect(
    screen.getByTestId('message').filter({ hasText: `the quoted one ${stamp}` })
  ).toHaveAttribute('data-highlighted', 'true', { timeout: 30_000 })
})

test('the card of a deleted message says it is deleted, and a link to a message that cannot be read stays a link', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const source = `Card gone ${stamp}`
  const here = `Card kept ${stamp}`
  const sourceId = await createRoom(source, `Start ${stamp}`)
  const deletedId = await bobSays(sourceId, `soon deleted ${stamp}`)
  await bobDeletes(sourceId, deletedId)
  const hereId = await createRoom(here, `Hello ${stamp}`)
  await bobSays(hereId, linkTo(sourceId, deletedId))
  // No such message: the server refuses it
  const unreadable = linkTo(sourceId, `$unknown${stamp}`)
  await bobSays(hereId, unreadable)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  const card = screen.getByTestId('linked-message')
  await expect(card).toHaveCount(1, { timeout: 30_000 })
  await expect(card).toContainText('Message deleted')
  await expect(card).toContainText(source)
  await expect(card).not.toContainText(`soon deleted ${stamp}`)

  // The other link: as before, its address and no card
  const bare = screen
    .getByTestId('message')
    .filter({ hasText: `unknown${stamp}` })
  await expect(bare).toBeVisible()
  await expect(bare.getByTestId('linked-message')).toHaveCount(0)
})

test('a link to a message sent in an encrypted room shows its card too', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const source = `Card clear ${stamp}`
  const secret = `Card secret ${stamp}`
  const sourceId = await createRoom(source, `Start ${stamp}`)
  const linkedId = await bobSays(sourceId, `quoted in secret ${stamp}`)
  await createRoom(secret, `Hello ${stamp}`, [], { encrypted: true })
  await signIn({ app, browser, screen })
  await untilUnlocked({ screen })
  await openRoom({ screen }, secret)

  await screen.getByTestId('composer-input').fill(linkTo(sourceId, linkedId))
  await screen.getByTestId('composer-send').click()

  const card = screen.getByTestId('linked-message')
  await expect(card).toHaveCount(1, { timeout: 30_000 })
  await expect(card).toContainText(`quoted in secret ${stamp}`)
  await expect(card).toContainText(source)
  // The homeserver previews nothing of an encrypted room (D211)
  await expect(screen.getByTestId('link-preview')).toHaveCount(0)
})
