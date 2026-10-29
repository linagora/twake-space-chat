import { type Browser, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

/** Content wider than the screen: a horizontal scroll (RGAA 10.11). */
const overflowsWidth = (browser: Browser): Promise<boolean> =>
  browser.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1
  )

// 320 px is the reflow of WCAG 1.4.10; 640 px is a 1280 px screen at 200 %
for (const width of [320, 640]) {
  test(`a phone of ${String(width)} px shows one pane at a time, without horizontal scroll`, async fixtures => {
    const { browser, screen } = fixtures
    const stamp = String(Date.now())
    await browser.setViewport({ width, height: 700 })
    await createRoom(`Narrow ${stamp}`, 'Fits on a phone')
    await signIn(fixtures)
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)

    // The conversation takes the screen; the list waits behind
    await openRoom(fixtures, `Narrow ${stamp}`)
    await expect(screen.getByTestId('timeline')).toContainText(
      'Fits on a phone'
    )
    await expect(screen.getByTestId('room-list')).toBeHidden()
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)

    // Its details, then back to the conversation and to the list
    // A press on the header of the room
    await screen.getByTestId('pane-title-button').click()
    // Shown at once, loading if the room is not there yet: never an empty pane
    await expect(screen.getByTestId('info-panel')).toBeVisible()
    await expect(screen.getByTestId('timeline')).toBeHidden()
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)
    await screen
      .getByTestId('info-panel')
      .getByRole('button', { name: 'Hide room info' })
      .click()
    await expect(screen.getByTestId('timeline')).toBeVisible()
    await screen.getByTestId('back-to-list').click()
    await expect(screen.getByTestId('room-list')).toBeVisible()
  })
}

test('the tooltip of a message menu closed with Escape does not stay over the composer once narrowed', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await browser.setViewport({ width: 1440, height: 900 })
  await createRoom(`Tooltip ${stamp}`, `Hover me ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, `Tooltip ${stamp}`)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Hover me ${stamp}` })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await browser.keyboard.press('Escape')
  await browser.setViewport({ width: 390, height: 844 })

  // No tooltip left over the composer: its « + » opens its menu
  await expect(
    screen.getByRole('tooltip').filter({ hasText: 'Message actions' })
  ).toBeHidden()
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-poll')).toBeVisible()
  await browser.keyboard.press('Escape')
  await browser.setViewport({ width: 1280, height: 720 })
})

test('a conversation at its bottom stays there when the window widens (#892)', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await browser.setViewport({ width: 390, height: 844 })
  const roomId = await createRoom(`Widen ${stamp}`, `first ${stamp}`)
  // Long enough to wrap on a phone, and to fill the timeline
  for (let index = 0; index < 25; index += 1) {
    await bobSays(
      roomId,
      `message ${String(index)} ${stamp} that runs over two lines on a phone`
    )
  }
  await signIn(fixtures)
  await openRoom(fixtures, `Widen ${stamp}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `message 24 ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })

  await browser.setViewport({ width: 1280, height: 720 })

  await expect
    .poll(() =>
      browser.evaluate(() => {
        const timeline = document.querySelector('[data-testid="timeline"]')
        return timeline
          ? timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight
          : Infinity
      })
    )
    .toBeLessThan(16)
  await expect(screen.getByTestId('jump-to-latest')).toHaveCount(0)
})

test('on a phone the name keeps the header: search is in the « … » (#892, D473)', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await browser.setViewport({ width: 390, height: 844 })
  const name = `perf test (Claude) ${stamp}`
  await createRoom(name, `hello ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByTestId('header-more')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('header-search')).toHaveCount(0)
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-search').click()
  await expect(screen.getByTestId('room-search')).toBeFocused({
    timeout: 30_000
  })

  // A wide screen keeps its button
  await browser.setViewport({ width: 1280, height: 720 })
  await expect(screen.getByTestId('header-search')).toBeVisible()
})
