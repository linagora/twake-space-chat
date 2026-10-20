import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The place of every message of the screen, rounded to the pixel, and the
// width the scroll bar takes (the runner draws it over the content: its
// style is read too, as a desktop with a mouse gives it room)
const places = (): string[] => [
  ...[
    ...document.querySelectorAll(
      '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
    )
  ].map(timeline => {
    const style = getComputedStyle(timeline)
    // The bar is hidden and takes no width: what scrolls is as wide inside
    return `${style.scrollbarWidth} ${String(timeline.offsetWidth - timeline.clientWidth)}`
  }),
  ...[...document.querySelectorAll('[data-testid="message-hover"]')].map(
    message => {
      const box = message.getBoundingClientRect()
      return `${String(Math.round(box.left))},${String(Math.round(box.top))},${String(Math.round(box.width))}x${String(Math.round(box.height))}`
    }
  )
]

test('a message never moves (the scroll bar keeps its place) when hovered or right-clicked', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Stable ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  // Enough messages to scroll: the bar shows under the pointer
  for (let index = 0; index < 25; index++)
    await bobSays(roomId, `Line ${String(index)}`)
  await bobSays(roomId, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const message = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'Hello' })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await browser.mouse.move(0, 0)
  expect(
    await browser.evaluate(() => {
      const timeline = document.querySelector(
        '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
      ) as HTMLElement
      return `${getComputedStyle(timeline).scrollbarWidth} ${String(timeline.offsetWidth - timeline.clientWidth)} ${String(timeline.scrollHeight > timeline.clientHeight)}`
    })
  ).toBe('none 0 true')
  const before = await browser.evaluate(places)

  await message.hover()
  expect(await browser.evaluate(places)).toEqual(before)

  // The runner has no right click: the event it would send
  await browser.evaluate(() => {
    document.querySelector('[data-testid="message-hover"]')?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 300
      })
    )
  })
  await expect(screen.getByTestId('message-forward')).toBeVisible()
  expect(await browser.evaluate(places)).toEqual(before)
  await browser.keyboard.press('Escape')
})
