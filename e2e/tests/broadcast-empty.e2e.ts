// An empty broadcast channel: under the mascot, the day it was made, its
// name, what a broadcast channel is for, and a button that invites its followers.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceBroadcastBobJoined } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an empty broadcast channel says when it was made, what it is for and invites followers', async ({
  app,
  browser,
  screen
}) => {
  const name = `Announce empty ${String(Date.now())}`
  await aliceBroadcastBobJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const card = screen.getByTestId('empty-conversation')
  await expect(card).toContainText(`Channel "${name}" is created`)
  await expect(card).toContainText(/\d{2}\/\d{2}\/\d{2}/)
  await expect(card).toContainText('Only the owner and moderators post in it')

  await card.getByTestId('invite-followers').click()
  await expect(screen.getByTestId('add-members-submit')).toBeVisible()
})

// Never over the room lines: a card centred over the whole conversation is
// only for a room without any line
test('an empty broadcast channel shows its card under the room lines, in the flow, never over them', async ({
  app,
  browser,
  screen
}) => {
  const name = `Announce under lines ${String(Date.now())}`
  // « Alice created », « Bob joined »: no message yet
  await aliceBroadcastBobJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('empty-conversation')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-line').first()).toBeVisible()

  const layout = await browser.evaluate(() => {
    const card = document.querySelector('[data-testid="empty-conversation"]')
    const timeline = document.querySelector('[data-testid="timeline"]')
    const lines = Array.from(
      document.querySelectorAll('[data-testid="room-line"]')
    )
    if (!card || !timeline || lines.length === 0) return null
    const box = card.getBoundingClientRect()
    let isInFlow = true
    for (
      let node: Element | null = card;
      node && node !== timeline;
      node = node.parentElement
    ) {
      if (getComputedStyle(node).position === 'absolute') isInFlow = false
    }
    const area = timeline.getBoundingClientRect()
    return {
      isAfterLines: lines.every(
        line =>
          (line.compareDocumentPosition(card) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
          0
      ),
      isBelowLines: lines.every(
        line => line.getBoundingClientRect().bottom <= box.top
      ),
      isInFlow,
      // Still centred across the conversation
      isCentredAcross:
        Math.abs(box.left + box.width / 2 - (area.left + area.width / 2)) < 40
    }
  })
  expect(layout).toEqual({
    isAfterLines: true,
    isBelowLines: true,
    isInFlow: true,
    isCentredAcross: true
  })
})

test('an empty channel and the nothing-selected pane share one borderless card style', async ({
  app,
  browser,
  screen
}) => {
  const name = `Announce card ${String(Date.now())}`
  await aliceBroadcastBobJoined(name)
  await signIn({ app, browser, screen })

  // Nothing selected: the mascot sits in the shared card
  const cardOf = (testId: string) =>
    browser.evaluate((id: string) => {
      const el = document.querySelector(`[data-testid="${id}"]`)
      const card = id === 'empty-illustration' ? el?.parentElement : el
      const s = card ? getComputedStyle(card) : undefined
      return s && `${s.borderTopWidth} ${s.borderRadius} ${s.paddingTop}`
    }, testId)
  await expect(screen.getByTestId('empty-illustration')).toBeVisible({
    timeout: 30_000
  })
  const none = await cardOf('empty-illustration')
  // No border: a bordered card looks like a button (#1044); still rounded
  expect(none).toMatch(/^0px 14px /)

  await openRoom({ screen }, name)
  await expect(screen.getByTestId('empty-conversation')).toBeVisible()
  expect(await cardOf('empty-conversation')).toBe(none)
})
