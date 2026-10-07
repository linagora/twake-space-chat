// GIFs through ToM (DECISION.md D63): the picker of the composer, trending
// first, then the search; the GIF picked is sent as an image. The stack runs a
// ToM without the proxy: its routes are answered here, with a real GIF.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TOM = 'http://127.0.0.1:3001'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

const gif = (id: string, title: string, relative: boolean) => ({
  id,
  title,
  // Relative to ToM, as it may be served; the full file is absolute
  preview_url: relative
    ? `/_twake/v1/gifs/media/${id}/preview?exp=9999999999&sig=x`
    : `${TOM}/_twake/v1/gifs/media/${id}/preview?exp=9999999999&sig=x`,
  url: `${TOM}/_twake/v1/gifs/media/${id}/full?exp=9999999999&sig=x`,
  width: 1,
  height: 1
})

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/** ToM, answered here: two pages of trending, one result for « cat ». */
async function answerAsTom(
  { browser }: Fixtures,
  seen: { queries: string[] }
): Promise<void> {
  await browser.route(`${TOM}/_twake/v1/gifs/**`, route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    const url = new URL(route.request.url)
    const media = url.pathname.match(/\/media\/[^/]+\/(preview|full)$/)
    if (media)
      return route.fulfill({
        status: 200,
        headers: cors,
        path: 'fixtures/pixel.gif'
      })
    const answer = (results: unknown[], next: number | null): Promise<void> =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: { results, next_page: next } as never
      })
    if (url.pathname.endsWith('/status'))
      return route.fulfill({
        status: 200,
        headers: cors,
        json: { enabled: true }
      })
    if (url.pathname.endsWith('/search')) {
      seen.queries.push(url.searchParams.get('q') ?? '')
      return answer([gif('cat', 'Dancing cat', true)], null)
    }
    return url.searchParams.get('page') === '2'
      ? answer([gif('three', 'Third', false)], null)
      : answer([gif('one', 'First', true), gif('two', 'Second', true)], 2)
  })
}

test('a user picks a GIF from the trending ones, searches, and sends it', async fixtures => {
  const { screen } = fixtures
  const name = `Gifs ${String(Date.now())}`
  const roomId = await createRoom(name, 'Show me a cat')
  const seen = { queries: [] as string[] }
  await answerAsTom(fixtures, seen)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-gif').click()
  // Trending first, the field named as Klipy asks
  const search = screen.getByTestId('gif-search')
  await expect(search).toHaveAttribute('placeholder', 'Search KLIPY')
  await expect(screen.getByTestId('gif-item')).toHaveCount(2)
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
  await expectNoAxeViolations(fixtures.browser)

  await screen.getByRole('button', { name: 'Dancing cat' }).click()
  await expect(screen.getByTestId('gif-dialog')).toHaveCount(0)
  // Uploaded to the room as an image: bob reads it, no one calls ToM again
  const image = screen.getByTestId('image-preview').getByRole('img')
  await expect(image).toBeVisible({ timeout: 30_000 })
  await expect(image).toHaveAttribute('alt', 'Dancing cat.gif')
  await expect(screen.getByTestId('message-sending')).toHaveCount(0)
  const content = await bobReadsLastContent(roomId)
  expect(content).toMatchObject({ msgtype: 'm.image', body: 'Dancing cat.gif' })
})
