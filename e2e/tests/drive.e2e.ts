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

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-drive').click()
  await expect(screen.getByTestId('composer-attachment')).toContainText(
    'report.txt',
    { timeout: 30_000 }
  )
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
  const banner = await screen.getByTestId('composer-problem').boundingBox()
  const composer = await screen.getByTestId('composer').boundingBox()
  expect(banner && composer && banner.y < composer.y / 2).toBe(true)
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(0)
  expect((await bobReadsLastContent(roomId)).body).toBe('Share the team drive')
})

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
  await expect.poll(size).toEqual({
    width: Math.min(900, viewport.width - 32),
    height: Math.min(800, viewport.height - 32)
  })

  const close = screen.getByTestId('drive-close')
  const skeleton = screen.getByTestId('drive-skeleton')
  await expect(close).toBeVisible()
  await expect(skeleton).toBeVisible()
  await drive.getByRole('button', { name: 'Ready to use' }).press('Enter')
  await expect(close).toHaveCount(0)
  await expect(skeleton).toHaveCount(0)
  await drive.getByRole('button', { name: 'Show cross' }).click()
  await expect(close).toBeVisible()

  await drive.getByRole('button', { name: 'Resize' }).click()
  await expect.poll(size).toEqual({ width: 640, height: 480 })

  await close.click()
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
})

const FAILED = 'Twake Drive could not be opened'

const FAILING_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', () => {
  parent.postMessage({
    type: '${INTENT}:error',
    error: { name: 'Error', message: 'The picker broke' }
  }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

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

  await expect(
    screen.getByRole('alert').filter({ hasText: FAILED })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('drive-dialog')).toHaveCount(0)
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

  const saved = screen.getByTestId('message-notice')
  await expect(saved).toContainText('Saved to Drive', { timeout: 30_000 })
  await saved.getByRole('button', { name: 'Organize' }).click()

  await expect(
    screen.getByTestId('message-notice').filter({ hasText: 'moved to' })
  ).toContainText('photo.png moved to /Projects/photo.png', {
    timeout: 30_000
  })
  expect(services.intent).toContain('MOVE')
})
