// Clément, 2026-12-03: a link to a room shows a card of the room, with one
// button by reader: « Open » for a room of the list, « Join » for an open
// room (joins through the servers of the link, then opens it), a neutral
// « Private room » when the server describes nothing; in an encrypted room an
// unknown room is never asked about (D211): « Room link » and « View ».
// Written for the nightly run, not run by hand (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, untilUnlocked } from './flows'
import { bobSays, createPublicRoom, createRoom } from './rooms'

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'

/** As « Share link » writes it (D749). */
const linkTo = (roomId: string): string =>
  `${APP}/rooms/${encodeURIComponent(roomId)}?via=localhost`

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a link to a room of the list shows its card, and « Open » goes there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const target = `Card target ${stamp}`
  const here = `Card here ${stamp}`
  const targetId = await createRoom(target, `Start ${stamp}`)
  const hereId = await createRoom(here, `Hello ${stamp}`)
  await bobSays(hereId, linkTo(targetId))
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  const card = screen.getByTestId('room-link-card')
  await expect(card).toHaveCount(1, { timeout: 30_000 })
  await expect(card).toContainText(target)
  // The message is only the link: the card, and no address
  await expect(
    screen.getByTestId('message').filter({ hasText: '/rooms/' })
  ).toHaveCount(0)
  await expectNoAxeViolations(browser)

  await screen.getByTestId('room-link-card-action').click()

  await expect
    .poll(async () =>
      (await browser.url()).includes(encodeURIComponent(targetId))
    )
    .toBe(true)
})

test('a link to an open room of someone else offers « Join », which joins and opens it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Card open ${stamp}`
  const here = `Card join ${stamp}`
  const openId = await createPublicRoom(name)
  const hereId = await createRoom(here, `Hello ${stamp}`)
  await bobSays(hereId, linkTo(openId))
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  const card = screen.getByTestId('room-link-card')
  await expect(card).toContainText(name, { timeout: 30_000 })
  await expect(card).toContainText(/channel/i)
  await expect(card).toContainText(/member/)
  const join = screen.getByTestId('room-link-card-action')
  await expect(join).toHaveText('Join')
  await expectNoAxeViolations(browser)

  await join.click()

  await expect
    .poll(async () =>
      (await browser.url()).includes(encodeURIComponent(openId))
    )
    .toBe(true)
})

test('a link to a room the server cannot describe shows a neutral card with no button', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const here = `Card private ${stamp}`
  const hereId = await createRoom(here, `Hello ${stamp}`)
  await bobSays(hereId, linkTo(`!nosuchroom${stamp}:localhost`))
  await signIn({ app, browser, screen })
  await openRoom({ screen }, here)

  const card = screen.getByTestId('room-link-card')
  await expect(card).toContainText('Private room', { timeout: 30_000 })
  await expect(screen.getByTestId('room-link-card-action')).toHaveCount(0)
})

test('in an encrypted room, a link to an unknown room offers « View » and asks nothing before the click (D211)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Card hidden ${stamp}`
  const secret = `Card secret ${stamp}`
  const openId = await createPublicRoom(name)
  await createRoom(secret, `Hello ${stamp}`, [], { encrypted: true })
  await signIn({ app, browser, screen })
  await untilUnlocked({ screen })
  await openRoom({ screen }, secret)

  await screen.getByTestId('composer-input').fill(linkTo(openId))
  await screen.getByTestId('composer-send').click()

  const card = screen.getByTestId('room-link-card')
  await expect(card).toContainText('Room link', { timeout: 30_000 })
  await expect(card).not.toContainText(name)
  await expect(screen.getByTestId('room-link-card-action')).toHaveText('View')

  await screen.getByTestId('room-link-card-action').click()

  await expect
    .poll(async () =>
      (await browser.url()).includes(encodeURIComponent(openId))
    )
    .toBe(true)
})
