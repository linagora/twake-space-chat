import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { showRoomInfo, signIn } from './flows'
import { aliceMarksDirectWithBob, createRoom, registerStranger } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the owner of an encrypted direct conversation invites their assistant, warned first', async fixtures => {
  const { screen, browser } = fixtures
  // A new user plays the assistant of alice: ToM, answered here, says so
  const { strangerId } = await registerStranger()
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: strangerId, deviceId: 'ASSISTANT', masterKey: 'none' }
    })
  )
  const stamp = String(Date.now())
  const secret = await createRoom(`Secret ${stamp}`, 'hi', [], {
    encrypted: true
  })
  await aliceMarksDirectWithBob(secret)
  const channel = await createRoom(`Channel ${stamp}`, 'hi')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Never in a channel in the clear, and no star in any header
  await fixtures.app.open(`/rooms/${encodeURIComponent(channel)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('header-invite-assistant')).toHaveCount(0)
  await expect(screen.getByTestId('header-favourite')).toHaveCount(0)

  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)
  const invite = screen.getByTestId('header-invite-assistant')
  await expect(invite).toHaveText('Invite the assistant', { timeout: 30_000 })
  // Cancelled: no one is invited
  await invite.click()
  const dialog = screen.getByRole('dialog', {
    name: 'Invite your assistant into this conversation?'
  })
  await expect(dialog).toContainText('read the messages sent from now on')
  await expect(dialog).toContainText('either of you can remove it')
  await expect(dialog).toContainText('« Ask my assistant »')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(invite).toBeVisible()

  // Confirmed: the assistant is invited, and the button goes
  await invite.click()
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(dialog).toHaveCount(0)
  await expect(invite).toHaveCount(0, { timeout: 30_000 })
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toContainText(
    strangerId.slice(1).split(':')[0] ?? ''
  )
})
