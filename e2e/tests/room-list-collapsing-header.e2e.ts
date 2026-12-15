// On a phone the title, the search and the chips of the room list hide when
// the list scrolls down and come back when it scrolls up (Clément,
// 2026-11-16). Above 769 px they never hide.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const ROOMS = 25

// Enough rooms for the list to scroll on a phone, whatever the demo data
async function seedRooms(stamp: string): Promise<void> {
  for (let index = 0; index < ROOMS; index += 1) {
    await createRoom(`Fold ${String(index)} ${stamp}`, `Hello ${stamp}`)
  }
}

async function scrollList(
  { browser }: Pick<Fixtures, 'browser'>,
  to: 'top' | 'bottom' | number
): Promise<void> {
  await browser.evaluate(target => {
    const list = document.querySelector('[data-testid="room-list"]')
    if (!list) return false
    list.scrollTop =
      target === 'top'
        ? 0
        : target === 'bottom'
          ? list.scrollHeight
          : (target as number)
    return true
  }, to)
}

test('on a phone, scrolling the room list down hides the header and scrolling up brings it back', async ({
  app,
  browser,
  screen
}) => {
  await browser.setViewport({ width: 390, height: 844 })
  await seedRooms(String(Date.now()))
  await signIn({ app, browser, screen })
  const header = screen.getByTestId('room-list-header')
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await expect(header).toHaveAttribute('data-collapsed', 'false')

  await scrollList({ browser }, 400)
  await expect(header).toHaveAttribute('data-collapsed', 'true', {
    timeout: 5000
  })

  await scrollList({ browser }, 300)
  await expect(header).toHaveAttribute('data-collapsed', 'false', {
    timeout: 5000
  })
})

test('on a phone, the header stays hidden at the bottom of the list, without flicker', async ({
  app,
  browser,
  screen
}) => {
  await browser.setViewport({ width: 390, height: 844 })
  await seedRooms(String(Date.now()))
  await signIn({ app, browser, screen })
  const header = screen.getByTestId('room-list-header')
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await scrollList({ browser }, 'bottom')
  await expect(header).toHaveAttribute('data-collapsed', 'true', {
    timeout: 5000
  })
  // Hiding the header changes the height of the list: it must not bring the
  // header back by itself. Bounded wait, ~500 ms, checked every 50 ms.
  const deadline = Date.now() + 500
  while (Date.now() < deadline) {
    expect(
      await browser.evaluate(
        () =>
          document
            .querySelector('[data-testid="room-list-header"]')
            ?.getAttribute('data-collapsed') ?? null
      )
    ).toBe('true')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await expect(header).toHaveAttribute('data-collapsed', 'true')
})

test('above 769 px the header never hides', async ({
  app,
  browser,
  screen
}) => {
  await browser.setViewport({ width: 1280, height: 720 })
  await seedRooms(String(Date.now()))
  await signIn({ app, browser, screen })
  const header = screen.getByTestId('room-list-header')
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await scrollList({ browser }, 'bottom')
  await new Promise(resolve => setTimeout(resolve, 500))
  await expect(header).toHaveAttribute('data-collapsed', 'false')
  await expect(header).toBeVisible()
})
