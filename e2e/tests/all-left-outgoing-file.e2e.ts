// « All on the left »: a picture going up stands where its message will land
// (Clément, 2026-12-04), so it does not jump sideways once sent.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const UPLOAD = '**/_matrix/media/*/upload*'
const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('with all bubbles on the left, a picture going up stands at the left edge of the sent one', async fixtures => {
  const { browser, screen, app } = fixtures
  const name = `All left upload ${String(Date.now())}`
  await createRoom(name, 'Hello')
  // The client in the page, as where there is no shared worker (D19)
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom(fixtures, name)

  // The server holds the upload until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(UPLOAD, async route => {
    await held
    await route.continue()
  })
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen.getByTestId('composer-send').click()

  const going = screen.getByTestId('outgoing-attachment').locator('img')
  await expect(going).toBeVisible({ timeout: 5_000 })
  const before = (await going.boundingBox())!

  release()
  await expect(screen.getByTestId('outgoing-attachment')).toHaveCount(0, {
    timeout: 30_000
  })
  const sent = screen.getByTestId('message').last().locator('img').first()
  await expect(sent).toBeVisible({ timeout: 30_000 })
  const after = (await sent.boundingBox())!

  expect(Math.abs(before.x - after.x)).toBeLessThanOrEqual(2)
})
