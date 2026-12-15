import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { findRoomId } from './rooms'

/**
 * The room list of an account with more than 100 rooms completes itself
 * (DECISION.md): the footer says what is still loading, and the rows reach
 * the total without a scroll. Account `perf` of `scripts/seed-large.mjs`
 * (300 channels and their space); skipped without it. Tag `perf`.
 */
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

    // The first window holds 100 rooms: the footer says the others come
    const footer = screen.getByTestId('room-list-more')
    await expect(footer).toBeVisible({ timeout: 60_000 })
    await expect(footer).toHaveText(/more conversations/)

    // No scroll: the list widens by itself, 100 rooms at a time
    await expect
      .poll(() => screen.getByTestId('room-row').count(), { timeout: 60_000 })
      .toBeGreaterThanOrEqual(ROOM_COUNT + 1)
    await expect(footer).toBeHidden()
  }
)
