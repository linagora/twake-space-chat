// The Broadcasts (DECISION.md D88): pages people follow, apart from the
// discussions, with a public web page when they are open to anyone. The
// public pages are the service of broadcast-pages/, on port 8095 of the
// stack (docker/docker-compose.yaml).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { showRoomInfo, signIn } from './flows'
import { aliceSays, findRoomId, login } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const PAGES = 'http://127.0.0.1:8095'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function matrix(
  method: string,
  path: string,
  token: string,
  body?: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(HOMESERVER + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const json = (await response.json()) as Record<string, unknown>
  if (!response.ok) throw new Error(`${path} ${JSON.stringify(json)}`)
  return json
}

/** The membership of bob in the room, as the homeserver says it. */
async function bobMembership(roomId: string): Promise<string | null> {
  const token = await login('alice')
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent('@bob:localhost')}`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  if (!response.ok) return null
  return ((await response.json()) as { membership?: string }).membership ?? null
}

test(
  'alice creates an open Broadcast, posts, and its public page shows the post',
  { timeout: 300_000 },
  async fixtures => {
    const { browser, screen } = fixtures
    const stamp = String(Date.now())
    const name = `Studio news ${stamp}`
    const slug = `studio-news-${stamp}`
    const post = `Shooting starts today ${stamp}`
    await signIn(fixtures, 'alice')

    // Its own entry of the rail, apart from the discussions
    await screen.getByTestId('rail-broadcasts').click()
    await expect(screen.getByTestId('broadcast-list')).toBeVisible({
      timeout: 30_000
    })
    await screen.getByTestId('create-page').click()
    await screen.getByTestId('create-name').fill(name)
    // The address follows the name; open to anyone by default
    await expect(screen.getByTestId('create-page-address')).toHaveValue(slug)
    await screen.getByTestId('create-submit').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
      timeout: 30_000
    })
    const roomId = await findRoomId(name)

    // Listed with the Broadcasts, never with the discussions
    await expect(
      screen
        .getByTestId('page-row')
        .filter({ has: screen.getByText(name, { exact: true }) })
    ).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('room-list')).toHaveCount(0)
    await screen.getByTestId('rail-discussions').click()
    await expect(screen.getByTestId('room-list')).toBeVisible()
    await expect(
      screen.getByTestId('room-list').getByText(name, { exact: true })
    ).toHaveCount(0)

    // Its info gives the link of its public page
    await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo(fixtures)
    await expect(screen.getByTestId('page-link')).toHaveText(
      `${PAGES}/b/${slug}`,
      { timeout: 30_000 }
    )

    await aliceSays(roomId, post)
    // The page is read at most once a minute: the post may wait for it
    await expect
      .poll(
        async () =>
          (await (await fetch(`${PAGES}/b/${slug}`)).text()).includes(post),
        { timeout: 90_000, intervals: [5_000] }
      )
      .toBe(true)
    const html = await (await fetch(`${PAGES}/b/${slug}`)).text()
    expect(html).toContain(`<link rel="canonical" href="${PAGES}/b/${slug}">`)
    expect(html).toContain('application/ld+json')
    expect(await (await fetch(`${PAGES}/sitemap.xml`)).text()).toContain(
      `${PAGES}/b/${slug}`
    )

    // A visitor without an account reads it: the axe check covers it too
    await browser.goto(`${PAGES}/b/${slug}`)
    await expect(screen.getByRole('heading', { name, level: 1 })).toBeVisible()
    await expect(screen.getByText(post)).toBeVisible()
  }
)

test(
  'a Broadcast on approval: no public page, bob asks, alice approves',
  { timeout: 300_000 },
  async fixtures => {
    const { screen } = fixtures
    const stamp = String(Date.now())
    const name = `Members club ${stamp}`
    await signIn(fixtures, 'alice')

    await screen.getByTestId('rail-broadcasts').click()
    await screen.getByTestId('create-page').click()
    await screen.getByTestId('create-name').fill(name)
    await screen.getByRole('combobox', { name: 'Who can follow' }).click()
    await screen.getByTestId('page-access-approval').click()
    // No address: no public page
    await expect(screen.getByTestId('create-page-address')).toHaveCount(0)
    await screen.getByTestId('create-submit').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
      timeout: 30_000
    })
    const roomId = await findRoomId(name)
    const { aliases } = await matrix(
      'GET',
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/aliases`,
      await login('alice')
    )
    expect(aliases).toEqual([])

    // Bob finds it in the directory and asks to follow (knock)
    const bob = await login('bob')
    const { chunk } = (await matrix(
      'POST',
      '/_matrix/client/v3/publicRooms',
      bob,
      {
        filter: {
          generic_search_term: name,
          room_types: ['app.twake.chat.page']
        }
      }
    )) as { chunk: { room_id: string; join_rule?: string }[] }
    expect(chunk.find(room => room.room_id === roomId)?.join_rule).toBe('knock')
    await matrix(
      'POST',
      `/_matrix/client/v3/knock/${encodeURIComponent(roomId)}`,
      bob,
      {}
    )

    await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo(fixtures)
    const request = screen.getByTestId('follow-request')
    await expect(request).toContainText('@bob:localhost', { timeout: 30_000 })
    await request.getByTestId('invite-accept').click()
    await expect
      .poll(() => bobMembership(roomId), { timeout: 30_000 })
      .toBe('invite')
    await expect(screen.getByTestId('follow-request')).toHaveCount(0, {
      timeout: 30_000
    })
  }
)
