// Who created and added whom shows as small lines among the messages
// (DECISION.md D380, QA audit UX-1): alice creates a room and adds bob, who
// joins at once; alice reads « created » and one « added », never a join.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a new group shows who created it and who was added, once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Lines ${stamp}`
  await createRoom(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const lines = screen.getByTestId('room-line')
  await expect(
    lines.filter({ hasText: /created the conversation/ })
  ).toHaveCount(1, { timeout: 30_000 })
  await expect(lines.filter({ hasText: /added .*bob/i })).toHaveCount(1)
  await expect(lines.filter({ hasText: /joined/ })).toHaveCount(0)
})
