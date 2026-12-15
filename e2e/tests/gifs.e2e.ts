// GIFs through twake-common-proxy (DECISION.md D63): the picker of the
// composer, trending first, then the search; the GIF picked is sent as an
// image. The proxy is not in the stack: answered here, with a real GIF.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const PROXY = 'https://proxy.twake.test'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-matrix-server-name',
  'access-control-allow-methods': 'GET'
}

// As twake-common-proxy answers: media URLs absolute or relative to it
const gif = (id: string, title: string) => ({
  id,
  title,
  blurPreview: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
  media: [
    {
      size: 'sm',
      format: 'webp',
      mime: 'image/webp',
      url: `/v1/media/9999999999/sig/${id}-preview`,
      width: 1,
      height: 1
    },
    {
      size: 'md',
      format: 'mp4',
      mime: 'video/mp4',
      url: `${PROXY}/v1/media/9999999999/sig/${id}-video`
    },
    {
      size: 'md',
      format: 'gif',
      mime: 'image/gif',
      url: `${PROXY}/v1/media/9999999999/sig/${id}-full`,
      width: 1,
      height: 1
    }
  ]
})

/**
 * The proxy, answered here: two pages of trending, one result for « cat ».
 * Every call but the media carries the OpenID token of the real homeserver.
 */
async function answerAsProxy(
  { browser }: Pick<Fixtures, 'browser'>,
  seen: { queries: string[]; tokens: Set<string>; servers: Set<string> }
): Promise<void> {
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.TWAKE_PROXY_URL = '${PROXY}'`
      ].join('\n')
    })
  )
  await browser.route(`${PROXY}/**`, async route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    const url = new URL(route.request.url)
    // The GIF picked arrives slowly: the composer shows it going out
    if (url.pathname.endsWith('-full'))
      await new Promise(resolve => setTimeout(resolve, 1_500))
    if (url.pathname.startsWith('/v1/media/'))
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'image/gif' },
        path: 'fixtures/pixel.gif'
      })
    const headers = route.request.headers
    seen.tokens.add(headers.authorization ?? '')
    seen.servers.add(headers['x-matrix-server-name'] ?? '')
    if (url.pathname === '/v1/modules')
      return route.fulfill({
        status: 200,
        headers: cors,
        json: {
          modules: {
            gif: {
              provider: 'klipy',
              mediaProxied: true,
              attribution: {
                name: 'KLIPY',
                url: 'https://klipy.com',
                searchPlaceholder: 'Search KLIPY'
              }
            }
          }
        }
      })
    const answer = (results: unknown[], next: string | null): Promise<void> =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: { provider: 'klipy', results, next } as never
      })
    if (url.pathname === '/v1/gif/search') {
      seen.queries.push(url.searchParams.get('q') ?? '')
      return answer([gif('cat', 'Dancing cat')], null)
    }
    return url.searchParams.get('cursor') === 'page-2'
      ? answer([gif('three', 'Third')], null)
      : answer([gif('one', 'First'), gif('two', 'Second')], 'page-2')
  })
}

test('a user picks a GIF from the trending ones, searches, and sends it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Gifs ${String(Date.now())}`
  const roomId = await createRoom(name, 'Show me a cat')
  const seen = {
    queries: [] as string[],
    tokens: new Set<string>(),
    servers: new Set<string>()
  }
  await answerAsProxy({ browser }, seen)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-emoji').click()
  await screen.getByTestId('picker-tab-gif').click()
  // Trending first, the field named as the proxy says Klipy asks
  const search = screen.getByTestId('gif-search').getByRole('textbox')
  await expect(search).toHaveAttribute('placeholder', 'Search KLIPY')
  await expect(screen.getByTestId('gif-item')).toHaveCount(2)
  // The previews load straight from the proxy, not through script
  await expect(screen.getByRole('img', { name: 'First' })).toHaveAttribute(
    'src',
    `${PROXY}/v1/media/9999999999/sig/one-preview`
  )
  await screen.getByTestId('gif-more').click()
  await expect(screen.getByTestId('gif-item')).toHaveCount(3)
  await expect(screen.getByTestId('gif-more')).toHaveCount(0)

  await search.fill('cat')
  await expect(screen.getByTestId('gif-item')).toHaveCount(1)
  await expect(
    screen.getByRole('button', { name: 'Dancing cat' })
  ).toBeVisible()
  expect(seen.queries).toEqual(['cat'])
  // The open picker is checked too, not only the room behind it
  await expectNoAxeViolations(browser)

  await screen.getByRole('button', { name: 'Dancing cat' }).click()
  // Closed at once, before the upload ends
  await expect(screen.getByTestId('gif-dialog')).toHaveCount(0, {
    timeout: 1_000
  })
  await expect(screen.getByTestId('upload-progress')).toBeVisible()
  // Uploaded to the room as an image: bob reads it, no one calls the proxy again
  const image = screen.getByTestId('image-preview').getByRole('img')
  await expect(image).toBeVisible({ timeout: 30_000 })
  await expect(image).toHaveAttribute('alt', 'Dancing cat.gif')
  await expect(screen.getByTestId('message-sending')).toHaveCount(0)
  const content = await bobReadsLastContent(roomId)
  expect(content).toMatchObject({ msgtype: 'm.image', body: 'Dancing cat.gif' })
  expect(String((content as { url?: unknown }).url)).toMatch(/^mxc:\/\//)
  // An OpenID token of the homeserver, never the access token of alice
  expect([...seen.servers]).toEqual(['localhost'])
  expect(seen.tokens.size).toBe(1)
  const [openId = ''] = [...seen.tokens]
  expect(openId).toMatch(/^Bearer .+/)
  // Synapse prefixes its access tokens, not its OpenID tokens
  expect(openId).not.toMatch(/^Bearer syt_/)
})

test('a GIF sent during a reply answers the quoted message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const quoted = `Send me a GIF ${stamp}`
  const name = `Reply gif ${stamp}`
  await createRoom(name, quoted)
  await answerAsProxy(
    { browser },
    {
      queries: [],
      tokens: new Set(),
      servers: new Set()
    }
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: quoted })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()

  await screen.getByTestId('composer-emoji').click()
  await screen.getByTestId('picker-tab-gif').click()
  await screen.getByRole('button', { name: 'First' }).click()

  // The reply ends at once; the GIF shows the quote
  await expect(screen.getByTestId('composer-context')).toBeHidden()
  const sent = screen
    .getByTestId('message')
    .filter({ has: screen.getByTestId('image-preview') })
  await expect(sent.getByTestId('message-quote')).toContainText(quoted, {
    timeout: 30_000
  })
})
