// #1203 (D693): the message a link led to is highlighted for about 2 s, then
// the highlight fades by itself, with no press in the conversation. Written
// for the nightly run, not run by hand.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the message a link led to loses its highlight after about two seconds, without any press (#1203)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Fade ${stamp}`, `Start ${stamp}`)
  const eventId = await bobSays(roomId, `the faded one ${stamp}`)
  await bobSays(roomId, `after it ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  const linked = screen
    .getByTestId('message')
    .filter({ hasText: `the faded one ${stamp}` })
  await expect(linked).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })

  // About 2 s later, nothing pressed: the highlight is gone
  await expect(linked).not.toHaveAttribute('data-highlighted', 'true', {
    timeout: 10_000
  })
})
