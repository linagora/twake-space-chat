// The side panel on a phone (issue #1033): the info of a room, and its media
// tabs, cover the whole viewport edge to edge, over the app bar; the way back
// stays in view while the panel scrolls on its own, and the conversation
// behind is out of reach.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('on a phone the room info covers the viewport and keeps its way back in view', async ({
  app,
  browser,
  screen
}) => {
  const name = `Phone info ${String(Date.now())}`
  await createRoom(name, 'info on a phone')
  await browser.setViewport({ width: 390, height: 600 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText('info on a phone')
  await showRoomInfo({ screen })
  const panel = screen.getByRole('dialog', { name: 'Details' })
  await expect(panel).toBeVisible()
  await expect(panel).toHaveAttribute('aria-modal', 'true')
  await screen.getByTestId('info-tab-media').click()

  // Edge to edge, top to bottom, over the app bar
  const covered = await browser.evaluate(() => {
    const info = document
      .querySelector<HTMLElement>('[data-testid="info-panel"]')
      ?.closest<HTMLElement>('[aria-modal="true"]')
    if (!info) return null
    const box = info.getBoundingClientRect()
    return {
      left: Math.round(box.left),
      top: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      // What is at the very top left of the screen: the panel, not the bar
      topIsPanel: info.contains(document.elementFromPoint(4, 4)),
      pageScroll: document.documentElement.scrollHeight - window.innerHeight
    }
  })
  expect(covered).not.toBeNull()
  expect(covered?.left).toBe(0)
  expect(covered?.top).toBe(0)
  expect(covered?.width).toBe(covered?.innerWidth)
  expect(covered?.height).toBe(covered?.innerHeight)
  expect(covered?.topIsPanel).toBe(true)
  expect(covered?.pageScroll).toBe(0)

  // The panel scrolls itself; the way back stays in view at its end
  const scrolled = await browser.evaluate(() => {
    const info = document.querySelector<HTMLElement>(
      '[data-testid="info-panel"]'
    )
    let scroller = info?.parentElement ?? null
    while (scroller && scroller.scrollHeight <= scroller.clientHeight)
      scroller = scroller.parentElement
    if (scroller) scroller.scrollTop = scroller.scrollHeight
    const back = document.querySelector('[data-testid="info-back"]')
    const box = back?.getBoundingClientRect()
    return {
      page: window.scrollY,
      backInView: box ? box.top >= 0 && box.bottom <= window.innerHeight : false
    }
  })
  expect(scrolled.page).toBe(0)
  expect(scrolled.backInView).toBe(true)

  // Behind it, the conversation cannot be reached
  await expect(screen.getByTestId('composer-send')).toBeHidden()

  await screen.getByTestId('info-back').click()
  await expect(screen.getByRole('dialog', { name: 'Details' })).toHaveCount(0)
  await expect(screen.getByTestId('timeline')).toContainText('info on a phone')
  await browser.setViewport({ width: 1280, height: 720 })
})

test('above the phone breakpoint the room info stays a column beside the conversation', async ({
  app,
  browser,
  screen
}) => {
  const name = `Wide info ${String(Date.now())}`
  await createRoom(name, 'info on a desktop')
  await browser.setViewport({ width: 1280, height: 720 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  await expect(screen.getByRole('dialog', { name: 'Details' })).toHaveCount(0)
  await expect(screen.getByTestId('timeline')).toContainText(
    'info on a desktop'
  )
})
