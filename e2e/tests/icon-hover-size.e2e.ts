import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// An icon button with no size is `medium`: its hover is 48 px, not the 56 px
// of twake-mui that touched the edges of a bar (Clément, 2026-10-28)
test('an icon button hovers in 48 px', async ({ app, browser, screen }) => {
  const stamp = String(Date.now())
  await createRoom(`Icon hover ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Icon hover ${stamp}`)

  const more = await screen.getByTestId('header-more').boundingBox()
  expect(Math.round(more!.height)).toBe(48)
  expect(Math.round(more!.width)).toBe(48)
})
