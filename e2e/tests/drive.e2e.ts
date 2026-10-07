import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'
import { PICKER, routeTwakeServices } from './twakeServices'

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
  await screen.getByTestId('attachment-send').click()

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
  expect((await bobReadsLastContent(roomId)).msgtype).toBe('m.file')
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
  await chat.getByTestId('attachment-send').click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
})
