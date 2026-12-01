import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobRoomAliceJoined } from './rooms'

// CALLS_ENABLED=false (D855): no entry to a call shows, even where the
// well-known names a LiveKit focus, as the local stack does
const HOMESERVER = 'http://127.0.0.1:8008'

test('with CALLS_ENABLED false, a room offers no call, neither in its header nor in its info', async fixtures => {
  const { browser, screen } = fixtures
  const name = `No calls ${String(Date.now())}`
  await bobRoomAliceJoined(name)
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        "window.CALLS_ENABLED = 'false'"
      ].join('\n')
    })
  )
  await signIn(fixtures)

  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('start-call')).toHaveCount(0)
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-search')).toBeVisible()
  await expect(screen.getByTestId('info-video')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})
