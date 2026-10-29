import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'
import {
  DRIVE,
  INTENT,
  LINK_PICKER,
  PICKER,
  routeTwakeServices
} from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user adds a file from Twake Drive, signing in to the Twake SSO on the way', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser, PICKER)

  const name = `Drive ${String(Date.now())}`
  const roomId = await createRoom(name, 'Send me the report')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // Signed in at the Twake SSO on the way in (D64): Drive opens at once
  // In the menu of the « + », beside the files of the computer
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  const dialog = screen.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('report.txt', { timeout: 30_000 })
  // Drive took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
  expect((await bobReadsLastContent(roomId)).msgtype).toBe('m.file')
})

test('a user sends the public link of a file of Twake Drive instead of the file', async fixtures => {
  const { browser, screen } = fixtures
  await routeTwakeServices(browser, LINK_PICKER)

  const name = `Drive link ${String(Date.now())}`
  const roomId = await createRoom(name, 'Where are the plans?')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // « Send a link » in Drive, beside « Attach » (D200): no file goes up
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe(`[plans.pdf](${DRIVE}/public?sharecode=plans)`)
  expect((await bobReadsLastContent(roomId)).msgtype).toBe('m.text')
  await expect(
    screen.getByRole('link', { name: 'plans.pdf' }).last()
  ).toBeVisible({ timeout: 30_000 })
})

test('inside Twake Space, Drive signs in through a popup and the frame stays', async fixtures => {
  const { app, browser } = fixtures
  const services = await routeTwakeServices(browser, PICKER)
  const name = `Drive embedded ${String(Date.now())}`
  const roomId = await createRoom(name, 'Send me the report')
  const space = '/twake-space-e2e/drive'
  await browser.route(`**${space}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Twake Space</title><body style="margin:0"><main><h1>Space</h1><iframe title="Chat" style="border:0;width:100vw;height:90vh" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads" src="/embed/rooms/${encodeURIComponent(roomId)}"></iframe></main></body></html>`
    })
  )
  // Signed in in this tab: the frame of Twake Space shares the session (D39)
  await signIn(fixtures)
  await expect(fixtures.screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await app.open(space)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(
    'Send me the report',
    {
      timeout: 30_000
    }
  )

  // The SSO in a popup: the code comes back to the frame, which never moved
  await chat.getByTestId('composer-attach').click()
  await chat.getByTestId('composer-drive').click()
  const dialog = chat.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('report.txt', { timeout: 30_000 })
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(await browser.url()).toContain(space)
  await chat
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
})

// Drive offers a shared drive as its shortcut, a « .url » file
// (linagora/twake-drive#4297): Chat never sends it as a file (#245)
const SHORTCUT_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', () => {
  parent.postMessage({ type: '${INTENT}:done', document: [{
    id: 'f3', name: 'Team.url', size: 176, mimeType: 'application/internet-shortcut',
    downloadLink: '${DRIVE}/files/download/f3'
  }] }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

test('a shortcut picked in Twake Drive is not sent, and the user is told to send a link', async fixtures => {
  const { browser, screen } = fixtures
  await routeTwakeServices(browser, SHORTCUT_PICKER)
  const name = `Drive shortcut ${String(Date.now())}`
  const roomId = await createRoom(name, 'Share the team drive')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByRole('alert')).toContainText(
    'Shortcuts can’t be sent as files',
    { timeout: 30_000 }
  )
  // A twake-mui toast at the top of the window, never between the
  // conversation and the composer
  const toast = await screen.getByTestId('composer-problem').boundingBox()
  const composer = await screen.getByTestId('composer').boundingBox()
  expect(toast && composer && toast.y < composer.y / 2).toBe(true)
  await expect(screen.getByTestId('attachment-dialog')).toHaveCount(0)
  expect((await bobReadsLastContent(roomId)).body).toBe('Share the team drive')
})

// A picker that waits: it tells the dialog what each of its buttons says
const WAITING_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><main><h1>Drive</h1>
<button data-say="readyToUse">Ready to use</button>
<button data-say="showCross">Show cross</button>
<button data-say="resize">Resize</button>
</main><script>
for (const button of document.querySelectorAll('button')) {
  button.addEventListener('click', () => {
    parent.postMessage({
      type: '${INTENT}:' + button.dataset.say,
      dimensions: { width: 640, height: 480 }
    }, '*')
  })
}
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

test('the dialog of Drive is 900 × 800 within the window, and closes by its own button until Drive shows one', async fixtures => {
  const { browser, screen } = fixtures
  await routeTwakeServices(browser, WAITING_PICKER)
  const name = `Drive dialog ${String(Date.now())}`
  await createRoom(name, 'Send me the report')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  const drive = browser.frameLocator('[data-testid="drive-picker"] iframe')
  await expect(drive.getByRole('heading', { name: 'Drive' })).toBeVisible({
    timeout: 30_000
  })
  const size = (): Promise<{ width: number; height: number }> =>
    browser.evaluate(() => {
      const box = document
        .querySelector('[data-testid="drive-picker"]')
        ?.getBoundingClientRect()
      return {
        width: Math.round(box?.width ?? 0),
        height: Math.round(box?.height ?? 0)
      }
    })
  const viewport = await browser.evaluate(() => ({
    width: innerWidth,
    height: innerHeight
  }))
  // 16 px around the dialog on a window smaller than 900 × 800
  await expect.poll(size).toEqual({
    width: Math.min(900, viewport.width - 32),
    height: Math.min(800, viewport.height - 32)
  })

  // While Drive loads the dialog has the only close button
  const close = screen.getByTestId('drive-close')
  await expect(close).toBeVisible()
  await drive.getByRole('button', { name: 'Ready to use' }).click()
  await expect(close).toHaveCount(0)
  await drive.getByRole('button', { name: 'Show cross' }).click()
  await expect(close).toBeVisible()

  // The size Drive asks for
  await drive.getByRole('button', { name: 'Resize' }).click()
  await expect.poll(size).toEqual({ width: 640, height: 480 })

  await close.click()
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
})
