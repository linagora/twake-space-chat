// A link to a public share of Twake Drive in a message
// (`https://<label>-drive.<domain>/public?sharecode=<code>`, domain of
// TWAKE_DRIVE_URL) is drawn as a card under its text: the name of the file,
// its kind and size, « Twake Drive »; a click opens the share in a new tab.
// The card is live: the browser of the reader asks the stack of the share
// (`GET /permissions/self`, then `GET /files/{id}`, the sharecode alone as
// Bearer: no SSO), never the homeserver (/preview_url is not asked). The
// stack is outside the e2e stack: answered here with `page.route`, as the
// real one answers.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSends, createRoom } from './rooms'
import { routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// `routeTwakeServices` sets TWAKE_DRIVE_URL to
// `https://{workplaceFqdn.localpart}.twake.test`: the domain is twake.test
const STACK = 'https://alice.twake.test'
const LINK = 'https://alice-drive.twake.test/public?sharecode=SHARE1#/'
const GONE = 'https://alice-drive.twake.test/public?sharecode=GONE'

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, accept, content-type',
  'access-control-allow-methods': 'GET'
}

const FILE = {
  data: {
    attributes: {
      type: 'file',
      name: 'report.zip',
      size: '5903137',
      mime: 'application/x-zip-compressed',
      class: 'application'
    }
  }
}

test('a link to a Drive share shows its file card, read with the sharecode alone', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Drive card ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Here is the file ${LINK} ${stamp}`
  })
  await routeTwakeServices(browser)
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  const read: { url: string; authorization: string | undefined }[] = []
  await browser.route(`${STACK}/**`, route => {
    const { method, url, headers } = route.request
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    read.push({ url, authorization: headers.authorization })
    if (url === `${STACK}/permissions/self`)
      return route.fulfill({
        status: 200,
        headers: cors,
        json: {
          data: {
            attributes: {
              permissions: {
                files: { type: 'io.cozy.files', values: ['f-1'] }
              }
            }
          }
        }
      })
    if (url === `${STACK}/files/f-1`)
      return route.fulfill({ status: 200, headers: cors, json: FILE })
    return route.fulfill({ status: 404, headers: cors, json: {} })
  })
  // The homeserver is asked for no preview of a link to a share
  const previewed: string[] = []
  await browser.route('**/preview_url?**', route => {
    previewed.push(route.request.url)
    return route.fulfill({ status: 404, headers: cors, json: {} })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: stamp })
  const card = message.getByTestId('drive-file-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText('report.zip')).toBeVisible()
  await expect(card.getByText(/ZIP/)).toBeVisible()
  await expect(card.getByText(/5\.9\s*MB/)).toBeVisible()
  await expect(card.getByText('Twake Drive')).toBeVisible()
  // The text stays, the card opens the share in another tab
  await expect(message).toContainText('Here is the file')
  const open = card.getByRole('link', { name: /report\.zip/ })
  await expect(open).toHaveAttribute('href', LINK)
  await expect(open).toHaveAttribute('target', '_blank')
  // Read live by the browser of the reader, with the sharecode alone
  expect(read.map(({ url }) => url)).toEqual([
    `${STACK}/permissions/self`,
    `${STACK}/files/f-1`
  ])
  for (const one of read) expect(one.authorization).toBe('Bearer SHARE1')
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})

test('a share Drive does not give leaves its link a plain link', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Drive gone ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Gone ${GONE} ${stamp}`
  })
  await routeTwakeServices(browser)
  await browser.addInitScript('delete window.SharedWorker')
  let asked = 0
  await browser.route(`${STACK}/**`, route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    asked += 1
    return route.fulfill({ status: 401, headers: cors, json: {} })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(0)
  await expect(message.getByTestId('drive-file-card')).toHaveCount(0)
  await expect(message.getByRole('link', { name: GONE })).toBeVisible()
  await expectNoAxeViolations(browser)
})
