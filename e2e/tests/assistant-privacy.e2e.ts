import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceMarksDirectWithBob, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an encrypted direct conversation tells what the assistant may do there', async fixtures => {
  const { screen, browser } = fixtures
  // ToM, answered here: the deployment has assistants, alice none yet
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 404,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { errcode: 'M_BOT_NOT_FOUND', error: 'No bot' }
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
  await expect(invite).toBeVisible({ timeout: 30_000 })
  await expect(invite).toHaveText('Invite the assistant')
  await invite.click()
  const dialog = screen.getByRole('dialog', {
    name: 'Your assistant and this conversation'
  })
  await expect(dialog).toContainText('encrypted end to end')
  await expect(dialog).toContainText('« Ask my assistant »')
  await screen.getByTestId('assistant-privacy-close').click()
  await expect(dialog).toHaveCount(0)
})
