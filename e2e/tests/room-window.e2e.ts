// A room the user comes back to opens on its latest page, as after a reload,
// however many messages the tab holds for it: during a call, people write in
// its channel while the user is elsewhere, and each return mounted every
// message held since the page loaded, slower and slower (2026-11-09). Going up
// shows the earlier ones again.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Rounds of messages bob writes while alice is in the other room. */
const ROUNDS = 12
const PER_ROUND = 10

test('a room held long in memory opens on its latest page, earlier ones above', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `the very first ${stamp}`
  const busy = await createRoom(`Busy ${stamp}`, first)
  await createRoom(`Elsewhere ${stamp}`, 'the other room')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Busy ${stamp}`)
  const timeline = screen.getByTestId('timeline')
  await expect(timeline).toContainText(first, { timeout: 30_000 })

  // Bob writes while alice is away; she comes back after each round: every
  // message reaches the tab live, and stays held there
  const said = (round: number, line: number): string =>
    `round ${String(round)} line ${String(line)}`
  for (let round = 0; round < ROUNDS; round += 1) {
    await openRoom({ screen }, `Elsewhere ${stamp}`)
    await expect(screen.getByTestId('timeline')).toContainText('the other room')
    for (let line = 0; line < PER_ROUND; line += 1)
      await bobSays(busy, said(round, line))
    await openRoom({ screen }, `Busy ${stamp}`)
    await expect(
      screen
        .getByTestId('message')
        .filter({ hasText: said(round, PER_ROUND - 1) })
    ).toBeVisible({ timeout: 30_000 })
  }

  // The latest message is there, the first one is not mounted
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: said(ROUNDS - 1, PER_ROUND - 1) })
  ).toBeVisible()
  await expect(
    screen.getByTestId('message').filter({ hasText: first })
  ).toHaveCount(0)
  const mounted = (): Promise<number> =>
    browser.evaluate(() => document.querySelectorAll('[data-message]').length)
  expect(await mounted()).toBeLessThan(ROUNDS * PER_ROUND)

  // Going up shows the earlier messages again, the reader kept in place: the
  // message on top before the turn is still on screen after it
  const topOffset = (id: string): Promise<number> =>
    browser.evaluate(messageId => {
      const list = document.querySelector('[data-testid="timeline"]')
      const element = document.getElementById(messageId)
      if (!list || !element) return Number.NaN
      return Math.round(
        element.getBoundingClientRect().top - list.getBoundingClientRect().top
      )
    }, id)
  const height = await browser.evaluate(
    () => document.querySelector('[data-testid="timeline"]')?.clientHeight ?? 0
  )
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  const topmost = await browser.evaluate(
    () => document.querySelector('[data-message]')?.id ?? ''
  )
  await timeline.hover()
  await browser.mouse.wheel(0, -100_000)
  await expect
    .poll(
      () =>
        browser.evaluate(() => document.querySelector('[data-message]')?.id),
      { timeout: 15_000 }
    )
    .not.toBe(topmost)
  await expect
    .poll(async () => {
      const offset = await topOffset(topmost)
      return offset >= 0 && offset < height
    })
    .toBe(true)

  // Further up, down to the first one
  const firstMessage = screen.getByTestId('message').filter({ hasText: first })
  for (
    let turn = 0;
    turn < 8 && (await firstMessage.count()) === 0;
    turn += 1
  ) {
    await browser.mouse.wheel(0, -100_000)
    await new Promise(resolve => setTimeout(resolve, 1_000))
  }
  await expect(firstMessage).toBeAttached()
  await expect(
    screen.getByTestId('message').filter({ hasText: said(0, 0) })
  ).toBeAttached()
})
