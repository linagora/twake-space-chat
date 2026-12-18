import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { findRoomId } from './rooms'

const ROOM_COUNT = 300

let isSeeded = true

afterEach(async ({ browser }) => {
  if (isSeeded) await expectNoAxeViolations(browser)
})

test(
  'the room list says it loads the rest, then holds every room without a scroll',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    isSeeded =
      (await findRoomId('Perf space', 'perf').catch(() => null)) !== null
    test.skip(!isSeeded, 'run scripts/seed-large.mjs first')
    await signIn({ app, browser, screen }, 'perf')

    const footer = screen.getByTestId('room-list-more')
    await expect(footer).toBeVisible({ timeout: 60_000 })
    await expect(footer).toHaveText(/more conversations/)

    await expect
      .poll(() => screen.getByTestId('room-row').count(), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(ROOM_COUNT + 1)
    await expect(footer).toBeHidden()
  }
)
