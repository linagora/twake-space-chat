import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { aliceEncryptsRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

test('a user reads what a linked page is under its message, without opening it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Link preview ${String(Date.now())}`
  const page = 'https://example.org/twake'
  await createRoom(name, `Read ${page}`)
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
        'og:site_name': 'Example',
        'og:image': 'mxc://localhost/twake-preview',
        'og:image:width': 1200,
        'og:image:height': 600
      }
    })
  })
  const pictures: string[] = []
  await browser.route(
    '**/media/thumbnail/localhost/twake-preview?**',
    route => {
      if (route.request.method === 'OPTIONS')
        return route.fulfill({ status: 204, headers: cors })
      pictures.push(new URL(route.request.url).searchParams.get('method') ?? '')
      return route.fulfill({
        status: 200,
        headers: cors,
        path: PHOTO
      })
    }
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: page })
  await expect(message.getByTestId('link-preview-title')).toHaveText(
    'Twake Workplace'
  )
  await expect(message.getByTestId('link-preview-description')).toHaveText(
    'The open source workplace.'
  )
  await expect(message.getByTestId('link-preview-image')).toBeVisible()
  await expect(message.getByTestId('link-preview-shimmer')).toHaveCount(0)
  expect(pictures[0]).toBe('scale')
  const banner = await message.getByTestId('link-preview-banner').boundingBox()
  expect(banner?.height ?? 0).toBeLessThanOrEqual(120)
  const cardBox = await message.getByTestId('link-preview').boundingBox()
  expect(cardBox?.height ?? 0).toBeLessThan(260)
  const card = message.getByTestId('link-preview')
  await expect(card).toHaveAttribute('href', page)
  await expect(card).toHaveAttribute('target', '_blank')
  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-links').click()
  await expect(screen.getByTestId('link-row')).toContainText('Twake Workplace')
  expect(asked).toEqual([page])
})

test('every link of a message is previewed: a card, then one row each in the same frame', async ({
  app,
  browser,
  screen
}) => {
  const name = `Three links ${String(Date.now())}`
  const pages = ['one', 'two', 'three'].map(
    page => `https://example.org/${page}`
  )
  await createRoom(name, `Review ${pages.join(' and ')}`)
  await browser.addInitScript('delete window.SharedWorker')
  await browser.route('**/preview_url?**', route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({
      status: 200,
      headers: cors,
      json: { 'og:title': new URL(route.request.url).searchParams.get('url') }
    })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: 'Review' })
  await expect(message.getByTestId('link-preview-frame')).toHaveCount(1)
  await expect(message.getByTestId('link-preview')).toHaveCount(1)
  await expect(message.getByTestId('link-preview-row')).toHaveCount(2)
  await expect(message.getByTestId('link-preview-title')).toHaveText(pages)
  await expect(message.getByTestId('link-preview-row').first()).toHaveAttribute(
    'href',
    pages[1]
  )
})

test('a bare domain is a link, previewed and listed as its https address', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'example.org/twake' })
  await expect(
    message.getByRole('link', { name: 'example.org/twake' })
  ).toHaveAttribute('href', 'https://example.org/twake')
  await expect(message.getByTestId('link-preview-title')).toHaveText(
    'Twake Workplace'
  )
  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-links').click()
  await expect(screen.getByTestId('link-row')).toContainText('Twake Workplace')
  expect(asked).toEqual(['https://example.org/twake'])
})

test('a link of an encrypted room is never asked of the homeserver', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByRole('link', { name: page })).toBeVisible()
  await new Promise(resolve => setTimeout(resolve, 1500))
  await expect(screen.getByTestId('link-preview')).toHaveCount(0)
  expect(asked).toEqual([])
})

test('the preview of a link goes when its room is encrypted while it is read', async ({
  app,
  browser,
  screen
}) => {
  const name = `Link then secret ${String(Date.now())}`
  const page = 'https://example.org/before'
  const roomId = await createRoom(name, `Read ${page}`)
  await browser.addInitScript('delete window.SharedWorker')
  await browser.route('**/preview_url?**', route =>
    route.request.method === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({
          status: 200,
          headers: cors,
          json: { 'og:title': 'Twake Workplace' }
        })
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('link-preview')).toBeVisible({
    timeout: 30_000
  })

  await aliceEncryptsRoom(roomId)

  await expect(screen.getByTestId('link-preview')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByRole('link', { name: page })).toBeVisible()
})
