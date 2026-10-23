// A web link previewed under its message, as in the links of the info
// (#568), through the homeserver: the browser never calls the site. The Synapse of the stack has previews off: its
// `preview_url` is answered here.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

test('a user reads what a linked page is under its message, without opening it', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Link preview ${String(Date.now())}`
  const page = 'https://example.org/twake'
  await createRoom(name, `Read ${page}`)
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  const asked: string[] = []
  await browser.route('**/preview_url?**', route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    asked.push(new URL(route.request.url).searchParams.get('url') ?? '')
    return route.fulfill({
      status: 200,
      headers: cors,
      json: {
        'og:title': 'Twake Workplace',
        'og:description': 'The open source workplace.',
        'og:site_name': 'Example'
      }
    })
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // No hover: the card is under the message, as in the links of the info
  const message = screen.getByTestId('message').filter({ hasText: page })
  await expect(message.getByTestId('link-preview-title')).toHaveText(
    'Twake Workplace'
  )
  await expect(message.getByTestId('link-preview-description')).toHaveText(
    'The open source workplace.'
  )
  // The links of the info show it from the same request
  await showRoomInfo(fixtures)
  await screen.getByTestId('info-tab-links').click()
  await expect(screen.getByTestId('link-row')).toContainText('Twake Workplace')
  expect(asked).toEqual([page])
})

test('a bare domain is a link, previewed and listed as its https address', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Bare domain ${String(Date.now())}`
  await createRoom(name, 'Read example.org/twake')
  await browser.addInitScript('delete window.SharedWorker')
  const asked: string[] = []
  await browser.route('**/preview_url?**', route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    asked.push(new URL(route.request.url).searchParams.get('url') ?? '')
    return route.fulfill({
      status: 200,
      headers: cors,
      json: { 'og:title': 'Twake Workplace' }
    })
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'example.org/twake' })
  await expect(
    message.getByRole('link', { name: 'example.org/twake' })
  ).toHaveAttribute('href', 'https://example.org/twake')
  await expect(message.getByTestId('link-preview-title')).toHaveText(
    'Twake Workplace'
  )
  await showRoomInfo(fixtures)
  await screen.getByTestId('info-tab-links').click()
  await expect(screen.getByTestId('link-row')).toContainText('Twake Workplace')
  expect(asked).toEqual(['https://example.org/twake'])
})

test('a link of an encrypted room is never asked of the homeserver', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Link secret ${String(Date.now())}`
  const page = 'https://example.org/secret'
  await createRoom(name, `Read ${page}`, [], { encrypted: true })
  await browser.addInitScript('delete window.SharedWorker')
  const asked: string[] = []
  await browser.route('**/preview_url?**', route => {
    asked.push(route.request.url)
    return route.fulfill({
      status: 200,
      headers: cors,
      json: { 'og:title': 'Leaked' }
    })
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByRole('link', { name: page })).toBeVisible()
  // Time for a preview to have been asked
  await new Promise(resolve => setTimeout(resolve, 1500))
  await expect(screen.getByTestId('link-preview')).toHaveCount(0)
  expect(asked).toEqual([])
})
