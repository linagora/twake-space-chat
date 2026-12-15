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

test('a user adds a file from Twake Drive, signing in to the Twake SSO on the way', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, PICKER)

  const name = `Drive ${String(Date.now())}`
  const roomId = await createRoom(name, 'Send me the report')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // Signed in at the Twake SSO on the way in (D64): Drive opens at once
  // In the menu of the « + », beside the files of the computer
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByTestId('composer-attachment')).toContainText(
    'report.txt',
    { timeout: 30_000 }
  )
  // Drive took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  await screen.getByTestId('composer-send').click()

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
  expect((await bobReadsLastContent(roomId)).msgtype).toBe('m.file')
})

test('a user sends the public link of a file of Twake Drive instead of the file', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, LINK_PICKER)

  const name = `Drive link ${String(Date.now())}`
  const roomId = await createRoom(name, 'Where are the plans?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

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

test('inside Twake Space, Drive signs in through a popup and the frame stays', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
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
  await expect(chat.getByTestId('composer-attachment')).toContainText(
    'report.txt',
    { timeout: 30_000 }
  )
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(await browser.url()).toContain(space)
  await chat.getByTestId('composer-send').click()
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

test('a shortcut picked in Twake Drive is not sent, and the user is told to send a link', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, SHORTCUT_PICKER)
  const name = `Drive shortcut ${String(Date.now())}`
  const roomId = await createRoom(name, 'Share the team drive')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByRole('alert')).toContainText(
    'Shortcuts can’t be sent as files',
    { timeout: 30_000 }
  )
  // A banner at the top of the room, never between the conversation and
  // the composer
  const banner = await screen.getByTestId('composer-problem').boundingBox()
  const composer = await screen.getByTestId('composer').boundingBox()
  expect(banner && composer && banner.y < composer.y / 2).toBe(true)
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(0)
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

test('the dialog of Drive is 900 × 800 within the window, and closes by its own button until Drive shows one', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, WAITING_PICKER)
  const name = `Drive dialog ${String(Date.now())}`
  await createRoom(name, 'Send me the report')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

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

  // While Drive loads the dialog has the only close button, over the
  // skeleton of Drive (D814)
  const close = screen.getByTestId('drive-close')
  const skeleton = screen.getByTestId('drive-skeleton')
  await expect(close).toBeVisible()
  await expect(skeleton).toBeVisible()
  // The skeleton covers the frame until it is ready: a click would land on
  // it, Enter reaches the button
  await drive.getByRole('button', { name: 'Ready to use' }).press('Enter')
  await expect(close).toHaveCount(0)
  await expect(skeleton).toHaveCount(0)
  await drive.getByRole('button', { name: 'Show cross' }).click()
  await expect(close).toBeVisible()

  // The size Drive asks for
  await drive.getByRole('button', { name: 'Resize' }).click()
  await expect.poll(size).toEqual({ width: 640, height: 480 })

  await close.click()
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
})

// #1257 (D760): « Add from Twake Drive » turned the whole page white on dev.
// A picker of Drive that fails, or never shows, leaves the conversation and
// what was being written on screen, and says so in a toast.
const FAILED = 'Twake Drive could not be opened'

// The picker of Drive greets, then fails
const FAILING_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', () => {
  parent.postMessage({
    type: '${INTENT}:error',
    error: { name: 'Error', message: 'The picker broke' }
  }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

// A page of Drive that never says a word: a blank frame
const SILENT_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body></body></html>`

test('a picker of Drive that fails leaves the conversation and the draft, and says so in a toast', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, FAILING_PICKER)
  const name = `Drive fails ${String(Date.now())}`
  await createRoom(name, 'Send me the report')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill('Here is the report')

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()

  // A toast, never an alert inside the dialog, and no dialog left
  await expect(
    screen.getByRole('alert').filter({ hasText: FAILED })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
  // Neither a white page nor the crash screen: the conversation is there
  await expect(screen.getByTestId('crash-screen')).toHaveCount(0)
  await expect(screen.getByTestId('timeline')).toContainText(
    'Send me the report'
  )
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Here is the report'
  )
  expect(await browser.url()).toContain('/rooms/')
})

test('a picker of Drive that never shows closes on Escape, and is given up after 30 s with a toast', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, SILENT_PICKER)
  const name = `Drive silent ${String(Date.now())}`
  await createRoom(name, 'Send me the report')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill('Here is the report')

  // While it loads, the dialog has its close button, and Escape closes it
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByTestId('drive-close')).toBeVisible({
    timeout: 30_000
  })
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
  await expect(
    screen.getByRole('alert').filter({ hasText: FAILED })
  ).toHaveCount(0)

  // Left open, it is given up after 30 s (READY_TIMEOUT_MS)
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByTestId('drive-close')).toBeVisible()
  await expect(
    screen.getByRole('alert').filter({ hasText: FAILED })
  ).toBeVisible({ timeout: 45_000 })
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
  await expect(screen.getByTestId('timeline')).toContainText(
    'Send me the report'
  )
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Here is the report'
  )
})

// « Save to Drive », then « Organize » (#952): Drive stores the file through
// its UPLOAD intent, then moves it through its MOVE intent (the folder picker).
// One fake page serves both: the data of MOVE carries `fileIds`.
const ORGANIZE_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', event => {
  const moving = JSON.stringify(event.data || {}).includes('fileIds')
  parent.postMessage({ type: '${INTENT}:done', document: [moving
    ? { _id: 'f1', name: 'photo.png', path: '/Projects/photo.png' }
    : { _id: 'f1', attributes: { name: 'photo.png' } }] }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

test('a file saved to Twake Drive can be organized: the popup offers it, and says where the file went', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, ORGANIZE_PICKER)
  const name = `Drive organize ${String(Date.now())}`
  await createRoom(name, 'a picture follows')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })

  const photo = screen.getByTestId('message').last()
  await photo.getByTestId('message-hover').hover()
  await photo.getByTestId('message-more').click()
  await screen.getByTestId('message-download').hover()
  await screen.getByTestId('message-download-drive').click()

  // The popup offers « Organize » beside « Saved to Drive »
  const saved = screen.getByTestId('message-notice')
  await expect(saved).toContainText('Saved to Drive', { timeout: 30_000 })
  await saved.getByRole('button', { name: 'Organize' }).click()

  // The folder picker of Drive (MOVE) opened, and what it chose is told
  await expect(
    screen.getByTestId('message-notice').filter({ hasText: 'moved to' })
  ).toContainText('photo.png moved to /Projects/photo.png', {
    timeout: 30_000
  })
  expect(services.intent).toContain('MOVE')
})
