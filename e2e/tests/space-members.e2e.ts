// The members of a room of Twake Space (its Matrix space or General room,
// aliased #twake-space-* by its bridge) follow Twake Space: Chat neither
// invites nor removes there, and says where they are managed.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the members of a room of Twake Space are managed in Twake Space', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Space room ${stamp}`
  await createRoom(room, `Hello ${stamp}`, [], {
    alias: `twake-space-e2e-${stamp}`
  })
  await signIn(fixtures)
  await openRoom(fixtures, room)
  await showRoomInfo(fixtures)

  await expect(screen.getByTestId('members-from-space')).toHaveText(
    'The members of this space are managed in Twake Space.',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('invite-member')).toHaveCount(0)
  await expect(screen.getByRole('button', { name: /^Remove / })).toHaveCount(0)
})
