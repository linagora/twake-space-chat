// A receipt goes up to what the user was shown (DECISION.md D575): the last
// message on screen of the main timeline, and a thread only from its window.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import {
  aliceHearsMentionsOnly,
  aliceMainReceiptEvent,
  aliceReadsUpToLast,
  aliceSays,
  aliceThreadReceipt,
  bobSays,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MESSAGES = 40

test('a receipt goes up to the last message on screen, then follows the scroll', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `On screen ${stamp}`
  const roomId = await createRoom(name, 'Before them')
  const ids: string[] = []
  for (let index = 0; index < MESSAGES; index += 1) {
    ids.push(await bobSays(roomId, `Unread ${String(index)} ${stamp}`))
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Unread 39 ${stamp}`,
    {
      timeout: 30_000
    }
  )
  const last = ids.at(-1) ?? ''
  const row = screen.getByTestId('room-row').filter({ hasText: name })

  // Opened at its first unread: the end of the room is far below
  await expect
    .poll(
      async () => ids.includes((await aliceMainReceiptEvent(roomId)) ?? ''),
      { timeout: 15_000 }
    )
    .toBe(true)
  await new Promise(resolve => setTimeout(resolve, 1000))
  expect(await aliceThreadReceipt(roomId, last)).toBeNull()
  // The pointer rests on the row, whose hover hides the badge from sight
  await expect(row.getByTestId('unread-badge')).toHaveCount(1)

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })

  await expect
    .poll(() => aliceThreadReceipt(roomId, last), { timeout: 15_000 })
    .toBe('main')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})

test('a reader up in the history reads nothing of what comes below', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Scrolled up ${stamp}`
  const roomId = await createRoom(name, 'Top of the room')
  for (let index = 0; index < MESSAGES; index += 1) {
    await aliceSays(roomId, `Old ${String(index)} ${stamp}`)
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Old 39 ${stamp}`,
    {
      timeout: 30_000
    }
  )

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  const below = await bobSays(roomId, `Far below ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Far below ${stamp}`
  )
  await new Promise(resolve => setTimeout(resolve, 3000))
  expect(await aliceThreadReceipt(roomId, below)).toBeNull()

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  await expect
    .poll(() => aliceThreadReceipt(roomId, below), { timeout: 15_000 })
    .toBe('main')
})

test('a thread not followed is read from its window, as its card says', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Not followed ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const rootId = await bobSays(roomId, `Root ${stamp}`)
  const reply = await bobSays(roomId, `Reply ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const card = screen
    .getByTestId('timeline')
    .first()
    .getByTestId('message')
    .filter({ hasText: `Root ${stamp}` })
    .getByTestId('thread-card')
  await expect(card).toContainText('1 unread message', { timeout: 30_000 })
  await new Promise(resolve => setTimeout(resolve, 1000))
  expect(await aliceThreadReceipt(roomId, reply)).toBeNull()

  await card.click()

  await expect
    .poll(() => aliceThreadReceipt(roomId, reply), { timeout: 15_000 })
    .toBe(rootId)
  await expect(card).not.toContainText('unread')
})

test('a followed thread far up says so, in a folded window that opens', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Followed ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  // Alice wrote its root: she follows it
  const rootId = await aliceSays(roomId, `Root ${stamp}`)
  for (let index = 0; index < MESSAGES; index++) {
    await aliceSays(roomId, `Filler ${stamp} ${String(index)}`)
  }
  const reply = await bobSays(roomId, `Reply ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The window of the thread, folded with its badge (no banner any more)
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true', {
    timeout: 30_000
  })
  await expect(screen.getByTestId('thread-unread')).toBeVisible()
  await new Promise(resolve => setTimeout(resolve, 1000))
  expect(await aliceThreadReceipt(roomId, reply)).toBeNull()

  await threadWindow.getByTestId('thread-minimize').click()

  await expect(threadWindow).toContainText(`Reply ${stamp}`, {
    timeout: 30_000
  })
  await expect
    .poll(() => aliceThreadReceipt(roomId, reply), { timeout: 15_000 })
    .toBe(rootId)
  await expect(screen.getByTestId('thread-unread')).toHaveCount(0)
})

test('a thread window over the conversation leaves it read', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Window over ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const rootId = await bobSays(roomId, `Root ${stamp}`)
  await bobSays(roomId, `Reply ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  await expect(screen.getByTestId('thread-panel')).toContainText(
    `Reply ${stamp}`
  )

  const beside = await bobSays(roomId, `Beside the window ${stamp}`)
  await expect
    .poll(() => aliceThreadReceipt(roomId, beside), { timeout: 15_000 })
    .toBe('main')
})

// Bug of 2026-11-25 (Clément, ng 0.17.2): a room opened on its unread
// messages, all on screen, kept its badge until a scroll. Its « New
// messages » separator came above them after the room went to its bottom,
// and pushed the last one below the edge: nothing read, the pointer at rest
// read nothing more
const READ_BEFORE = 30

/** A room of bob's messages that alice read; she is in another room. */
async function readRoomThenElsewhere(
  fixtures: Fixtures,
  name: string,
  elsewhere: string
): Promise<string> {
  const roomId = await createRoom(name, `Read ${name}`)
  for (let index = 0; index < READ_BEFORE; index += 1) {
    await bobSays(roomId, `Already read ${String(index)}`)
  }
  await aliceReadsUpToLast(roomId)
  await createRoom(elsewhere, `Hello ${elsewhere}`)
  await signIn(fixtures)
  await openRoom(fixtures, elsewhere)
  return roomId
}

test('a room opened on its one unread message reads it at once, the pointer at rest', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Opened on unread ${stamp}`
  const roomId = await readRoomThenElsewhere(
    { app, browser, screen },
    name,
    `Elsewhere ${stamp}`
  )
  const last = await bobSays(roomId, `The new one ${stamp}`)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveText('1', {
    timeout: 30_000
  })

  await openRoom({ screen }, name)

  await expect
    .poll(() => aliceThreadReceipt(roomId, last), { timeout: 5_000 })
    .toBe('main')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})

test('a « mentions only » room opened on its unread messages, all on screen, reads them at once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Quiet on unread ${stamp}`
  const roomId = await readRoomThenElsewhere(
    { app, browser, screen },
    name,
    `Elsewhere quiet ${stamp}`
  )
  await aliceHearsMentionsOnly(roomId)
  let last = ''
  for (let index = 0; index < 3; index += 1) {
    last = await bobSays(roomId, `New ${String(index)} ${stamp}`)
  }
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-muted')).toBeVisible({ timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveText('3', {
    timeout: 30_000
  })

  await openRoom({ screen }, name)

  await expect
    .poll(() => aliceThreadReceipt(roomId, last), { timeout: 5_000 })
    .toBe('main')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})
