// The members of a room of Twake Space (its Matrix space or General room,
// aliased #twake-space-* by its bridge) follow Twake Space: Chat neither
// invites nor removes there, and says where they are managed.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, startCall } from './flows'
import { createRoom, spaceRoomAliceMember } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the members of a room of Twake Space are managed in Twake Space', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Space room ${stamp}`
  await createRoom(room, `Hello ${stamp}`, [], {
    alias: `twake-space-e2e-${stamp}`
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await showRoomInfo({ screen })

  await expect(screen.getByTestId('members-from-space')).toHaveText(
    'The members of this space are managed in Twake Space.',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('invite-member')).toHaveCount(0)
  await expect(screen.getByRole('button', { name: /^Remove / })).toHaveCount(0)
})

test('the bridge of Twake Space is no member of its room', async ({
  app,
  browser,
  screen
}) => {
  const room = `Space bridge ${String(Date.now())}`
  // Created by bob: he stands for the bridge, the creator of such a room
  await spaceRoomAliceMember(room)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await showRoomInfo({ screen })

  const members = screen.getByTestId('room-members')
  await expect(members).toContainText('@alice:localhost', { timeout: 30_000 })
  await expect(members).not.toContainText('@bob:localhost')
  await expect(screen.getByText('1 member').first()).toBeVisible()
})

test('a member of a room of Twake Space joins its call', async ({
  app,
  browser,
  screen
}) => {
  const room = `Space call ${String(Date.now())}`
  await spaceRoomAliceMember(room)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await startCall({ screen })
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-stage')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByText('You may not join a call in this conversation.')
  ).toHaveCount(0)
  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)
})
