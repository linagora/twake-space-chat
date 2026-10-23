// The Broadcasts (DECISION.md D90): pages people follow, with a public web
// page when they are open to anyone; listed with the discussions, under
// their filter « Broadcasts » (D109). The
// public pages are served by ToM (D112), on port 3001 of the stack
// (docker/docker-compose.yaml).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { showRoomInfo, signIn } from './flows'
import {
  aliceBroadcastBobJoined,
  aliceSays,
  createRoomAlone,
  findRoomId,
  login
} from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const PAGES = 'http://127.0.0.1:3001'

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
    // A channel where only moderators post, made before D90
    const channel = `Announcements ${stamp}`
    await aliceBroadcastBobJoined(channel)
    const plain = `Plain talk ${stamp}`
    await createRoomAlone(plain, 'Anyone posts here')
    await signIn(fixtures, 'alice')

    // The « New » menu of the room list makes it
    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-page').click()
    await screen.getByTestId('create-name').fill(name)
    // The address follows the name; open to anyone by default
    await expect(screen.getByTestId('create-page-address')).toHaveValue(slug)
    await screen.getByTestId('create-submit').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
      timeout: 30_000
    })
    const roomId = await findRoomId(name)

    // Listed with the discussions; the filter « Broadcasts » keeps it and
    // the channel where only moderators post, not the other rooms
    const rowOf = (text: string) =>
      screen.getByTestId('room-row').filter({ hasText: text })
    await expect(rowOf(name)).toBeVisible({ timeout: 30_000 })
    await expect(rowOf(channel)).toBeVisible({ timeout: 30_000 })
    await screen.getByTestId('room-view-broadcasts').click()
    await expect(rowOf(name)).toBeVisible()
    await expect(rowOf(channel)).toBeVisible()
    await expect(rowOf(plain)).toHaveCount(0)
    await screen.getByTestId('room-view-all').click()
    await expect(rowOf(plain)).toBeVisible()

    // Empty, it offers to copy the link of its public page (D112)
    await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await expect(screen.getByTestId('empty-public-link')).toBeVisible({
      timeout: 30_000
    })
    // Its info gives the link, beside the search too
    await showRoomInfo(fixtures)
    await expect(screen.getByTestId('page-link')).toHaveText(
      `${PAGES}/b/${slug}`,
      { timeout: 30_000 }
    )
    // The link sits in the card of the description, with its copy; the
    // colour of the page moved to « Edit » (D350)
    await expect(screen.getByTestId('page-link-copy')).toBeVisible()
    await expect(screen.getByTestId('page-color')).toHaveCount(0)
    await screen.getByTestId('info-edit').click()
    // Only the colour of the page (Dxxx): no title, help or cover; a dot of
    // the palette, saved at once as the hex it always was
    await expect(screen.getByTestId('page-style')).toBeVisible()
    await expect(screen.getByTestId('page-cover')).toHaveCount(0)
    await screen.getByTestId('page-color-3').click()
    await expect(screen.getByTestId('page-color-3')).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 30_000 }
    )
    await expect
      .poll(
        async () =>
          (
            (await matrix(
              'GET',
              `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/app.twake.chat.page_style/`,
              await login('alice')
            )) as { accent_color?: string }
          ).accent_color,
        { timeout: 30_000 }
      )
      .toBe('#006BD8')
    // Still picked after a reload
    await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo(fixtures)
    await screen.getByTestId('info-edit').click()
    await expect(screen.getByTestId('page-color-3')).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 30_000 }
    )
    await screen.getByTestId('edit-room-back').click()
    await screen.getByTestId('info-more').click()
    await expect(screen.getByTestId('info-public-link')).toBeVisible()

    const postId = await aliceSays(roomId, post)
    // The page is read at most once a minute: the post may wait for it
    await expect
      .poll(
        async () =>
          (await (await fetch(`${PAGES}/b/${slug}`)).text()).includes(post),
        { timeout: 90_000, intervals: [5_000] }
      )
      .toBe(true)
    const html = await (await fetch(`${PAGES}/b/${slug}`)).text()
    // The colour picked in « Edit » is the accent of the page (D350)
    expect(html.toUpperCase()).toContain('--ACCENT: #006BD8')
    expect(html).toContain(`<link rel="canonical" href="${PAGES}/b/${slug}">`)
    expect(html).toContain('application/ld+json')
    expect(await (await fetch(`${PAGES}/sitemap.xml`)).text()).toContain(
      `${PAGES}/b/${slug}`
    )

    // A visitor without an account reads it: the axe check covers it too
    await browser.goto(`${PAGES}/b/${slug}`)
    await expect(screen.getByRole('heading', { name, level: 1 })).toBeVisible()
    await expect(screen.getByText(post)).toBeVisible()

    // A visitor without an account reacts and reports (D122): ToM answers
    // with the page again; the report goes to the admins of Synapse
    const form = (fields: Record<string, string>) =>
      new URLSearchParams(fields).toString()
    const react = await fetch(`${PAGES}/b/${slug}/react`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ event_id: postId, key: '🎉' })
    })
    expect(react.status).toBe(303)
    const report = await fetch(`${PAGES}/b/${slug}/report`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ event_id: postId, reason: 'Spam' })
    })
    expect(report.status).toBe(303)
    // Alice sees the reaction of the visitor under her post
    await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await expect(
      screen.getByTestId('reaction').filter({ hasText: '🎉' })
    ).toContainText('1', { timeout: 60_000 })

    // A private room has no link; nor has a public channel that anyone may
    // join: its page is an opt-in of its owner, over a history anyone reads
    // (D178)
    const plainId = await findRoomId(plain)
    await fixtures.app.open(`/rooms/${encodeURIComponent(plainId)}`)
    await showRoomInfo(fixtures)
    await expect(screen.getByTestId('info-more')).toBeVisible({
      timeout: 30_000
    })
    await expect(screen.getByTestId('info-public-link')).toHaveCount(0)
    const channelId = await findRoomId(channel)
    await fixtures.app.open(`/rooms/${encodeURIComponent(channelId)}`)
    await showRoomInfo(fixtures)
    await expect(screen.getByTestId('info-more')).toBeVisible({
      timeout: 30_000
    })
    await expect(screen.getByTestId('info-public-link')).toHaveCount(0)
    await expect(screen.getByTestId('channel-public-page')).toHaveCount(0)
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

    await screen.getByTestId('create-room').click()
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
    // No public page, so no cover or colour to style it, in « Edit » either
    await expect(screen.getByTestId('page-settings')).toBeVisible()
    await screen.getByTestId('info-edit').click()
    await expect(screen.getByTestId('edit-room')).toBeVisible()
    await expect(screen.getByTestId('page-style')).toHaveCount(0)
    await screen.getByTestId('edit-room-back').click()
    await request.getByTestId('invite-accept').click()
    await expect
      .poll(() => bobMembership(roomId), { timeout: 30_000 })
      .toBe('invite')
    await expect(screen.getByTestId('follow-request')).toHaveCount(0, {
      timeout: 30_000
    })
  }
)

test(
  'the « address is taken » alert goes with the address field',
  { timeout: 300_000 },
  async fixtures => {
    const { screen } = fixtures
    const name = `Twin address ${String(Date.now())}`
    await signIn(fixtures, 'alice')

    const submit = async (): Promise<void> => {
      await screen.getByTestId('create-room').click()
      await screen.getByTestId('create-page').click()
      await screen.getByTestId('create-name').fill(name)
    }
    await submit()
    await screen.getByTestId('create-submit').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
      timeout: 30_000
    })

    // Same name, so same address
    await submit()
    await screen.getByTestId('create-submit').click()
    const alert = screen.getByRole('alert').filter({ hasText: 'taken' })
    await expect(alert).toBeVisible({ timeout: 30_000 })
    await screen.getByRole('combobox', { name: 'Who can follow' }).click()
    await screen.getByTestId('page-access-approval').click()
    await expect(screen.getByTestId('create-page-address')).toHaveCount(0)
    await expect(alert).toHaveCount(0)
  }
)
