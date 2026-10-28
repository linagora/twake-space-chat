import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the owner of a room notifies everyone with « @room »', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Room mention ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Room mention ${stamp}`)

  const input = screen.getByTestId('composer-input')
  // A bare « @ » offers it last, as Slack does: Enter still takes a person
  await input.fill('@')
  await expect(screen.getByTestId('mention-suggestion').last()).toContainText(
    '@room'
  )
  await expect(
    screen.getByTestId('mention-suggestion').first()
  ).not.toContainText('@room')
  await input.press('Enter')
  await expect(input).not.toContainText('@room')
  // « @all » finds it, as in other apps
  await input.fill('@all')
  await expect(screen.getByTestId('mention-suggestion').first()).toContainText(
    '@room'
  )
  await input.press('Enter')
  await expect(input).toHaveText('@room ')
  await input.pressSequentially(`meeting ${stamp}`)
  await input.press('Enter')

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      body: `@room meeting ${stamp}`,
      'm.mentions': { room: true }
    })
})
