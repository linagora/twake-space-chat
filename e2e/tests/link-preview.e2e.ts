// A web link previewed on hover, through the homeserver: the browser never
// calls the site. The Synapse of the stack has previews off: its
// `preview_url` is answered here.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

test('a user hovers a link and reads what the page is without opening it', async fixtures => {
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

  const link = screen.getByRole('link', { name: page })
  await link.hover()
  await expect(screen.getByTestId('link-preview-title')).toHaveText(
    'Twake Workplace'
  )
  await expect(screen.getByTestId('link-preview-description')).toHaveText(
    'The open source workplace.'
  )
  // The open preview is checked too
  await expectNoAxeViolations(browser)

  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('link-preview')).toHaveCount(0)
  // Left, then hovered again: the preview comes from the cache
  await screen.getByTestId('composer-input').hover()
  await link.hover()
  await expect(screen.getByTestId('link-preview-title')).toBeVisible()
  expect(asked).toEqual([page])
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

  await screen.getByRole('link', { name: page }).hover()
  // Longer than the delay of the hover preview
  await new Promise(resolve => setTimeout(resolve, 1500))
  await expect(screen.getByTestId('link-preview')).toHaveCount(0)
  expect(asked).toEqual([])
})
