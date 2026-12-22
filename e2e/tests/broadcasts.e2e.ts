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
const PAGES = 'http://127.0.0.1:3003'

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
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Studio news ${stamp}`
    const slug = `studio-news-${stamp}`
    const post = `Shooting starts today ${stamp}`
    const channel = `Announcements ${stamp}`
    await aliceBroadcastBobJoined(channel)
    const plain = `Plain talk ${stamp}`
    await createRoomAlone(plain, 'Anyone posts here')
    await signIn({ app, browser, screen }, 'alice')

    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-page').click()
    await screen.getByTestId('create-name').fill(name)
    await expect(screen.getByTestId('create-page-address')).toHaveValue(slug)
    await screen.getByTestId('create-submit').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
      timeout: 30_000
    })
    const roomId = await findRoomId(name)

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

    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await expect(screen.getByTestId('empty-public-link')).toBeVisible({
      timeout: 30_000
    })
    await showRoomInfo({ screen })
    await expect(screen.getByTestId('page-link')).toHaveText(
      `${PAGES}/b/${slug}`,
      { timeout: 30_000 }
    )
    await expect(screen.getByTestId('page-link-copy')).toBeVisible()
    await expect(screen.getByTestId('page-color')).toHaveCount(0)
    await screen.getByTestId('info-edit').click()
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
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    await screen.getByTestId('info-edit').click()
    await expect(screen.getByTestId('page-color-3')).toHaveAttribute(
      'aria-checked',
      'true',
      { timeout: 30_000 }
    )
    await screen.getByTestId('edit-room-back').click()
    await screen.getByTestId('info-more').click()
    await expect(screen.getByTestId('info-public-link')).toBeVisible()

    await aliceSays(roomId, post)
    await expect
      .poll(
        async () =>
          (await (await fetch(`${PAGES}/b/${slug}`)).text()).includes(post),
        { timeout: 90_000, intervals: [5_000] }
      )
      .toBe(true)
    const html = await (await fetch(`${PAGES}/b/${slug}`)).text()
    expect(html.toUpperCase()).toMatch(/--ACCENT: ?#006BD8/)
    expect(html).toContain(`<link rel="canonical" href="${PAGES}/b/${slug}"`)
    expect(html).toContain('application/ld+json')
    expect(await (await fetch(`${PAGES}/sitemap.xml`)).text()).toContain(
      `${PAGES}/b/${slug}`
    )

    await browser.goto(`${PAGES}/b/${slug}`)
    await expect(screen.getByRole('heading', { name, level: 1 })).toBeVisible()
    await expect(screen.getByText(post)).toBeVisible()

    const plainId = await findRoomId(plain)
    await app.open(`/rooms/${encodeURIComponent(plainId)}`)
    await showRoomInfo({ screen })
    await expect(screen.getByTestId('info-more')).toBeVisible({
      timeout: 30_000
    })
    await expect(screen.getByTestId('info-public-link')).toHaveCount(0)
    const channelId = await findRoomId(channel)
    await app.open(`/rooms/${encodeURIComponent(channelId)}`)
    await showRoomInfo({ screen })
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
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Members club ${stamp}`
    await signIn({ app, browser, screen }, 'alice')

    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-page').click()
    await screen.getByTestId('create-name').fill(name)
    await screen.getByRole('combobox', { name: 'Who can follow' }).click()
    await screen.getByTestId('page-access-approval').click()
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

    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    const request = screen.getByTestId('follow-request')
    await expect(request).toContainText('@bob:localhost', { timeout: 30_000 })
    await expect(screen.getByTestId('page-settings')).toBeVisible()
    await screen.getByTestId('info-edit').click()
    await expect(screen.getByTestId('edit-room')).toBeVisible()
    await expect(screen.getByTestId('page-style')).toHaveCount(0)
    await screen.getByTestId('edit-room-back').click()
    await request.getByTestId('invite-accept').click()
    await expect
      .poll(() => bobMembership(roomId), { timeout: 30_000 })
      .toMatch(/^(invite|join)$/)
    await expect(screen.getByTestId('follow-request')).toHaveCount(0, {
      timeout: 30_000
    })
  }
)

test(
  'the « address is taken » alert goes with the address field',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const name = `Twin address ${String(Date.now())}`
    await signIn({ app, browser, screen }, 'alice')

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

test(
  'a follower of a Broadcast is offered « Add members »',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const name = `Follower view ${String(Date.now())}`
    const roomId = await aliceBroadcastBobJoined(name)
    const room = `/rooms/${encodeURIComponent(roomId)}`

    await signIn({ app, browser, screen }, 'bob')
    await app.open(room)
    await showRoomInfo({ screen })
    await screen.getByTestId('info-tab-members').click()
    await expect(screen.getByTestId('invite-member')).toBeVisible({
      timeout: 30_000
    })
  }
)

test(
  'the owner of a Broadcast is offered « Add members » in its members',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const name = `Owner view ${String(Date.now())}`
    const roomId = await aliceBroadcastBobJoined(name)

    await signIn({ app, browser, screen }, 'alice')
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    await screen.getByTestId('info-tab-members').click()
    await expect(screen.getByTestId('invite-member')).toBeVisible({
      timeout: 30_000
    })
  }
)

test(
  'the admin of a Broadcast invites bob as a Moderator, who may then post',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const name = `Invite moderator ${String(Date.now())}`
    const alice = await login('alice')
    const roomId = (
      await matrix('POST', '/_matrix/client/v3/createRoom', alice, {
        name,
        preset: 'public_chat',
        power_level_content_override: { events_default: 50 }
      })
    ).room_id as string

    await signIn({ app, browser, screen }, 'alice')
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)
    await showRoomInfo({ screen })
    await screen.getByTestId('info-tab-members').click()
    await expect(screen.getByTestId('invite-member')).toContainText(
      'Invite readers',
      { timeout: 30_000 }
    )
    await screen.getByTestId('invite-member').click()
    const dialog = screen.getByTestId('add-members-dialog')
    await expect(
      dialog.getByRole('heading', { name: 'Invite readers' })
    ).toBeVisible()
    await dialog.getByTestId('add-member-search').fill('@bob:localhost')
    await dialog.getByTestId('add-member-option').first().click()
    await dialog.getByRole('combobox', { name: /^Role/ }).click()
    await screen.getByRole('option', { name: 'Moderator' }).click()
    await dialog.getByTestId('add-members-submit').click()
    await expect(screen.getByTestId('add-members-dialog')).toHaveCount(0, {
      timeout: 30_000
    })

    await matrix(
      'POST',
      `/_matrix/client/v3/join/${encodeURIComponent(roomId)}`,
      await login('bob'),
      {}
    )
    const levels = (await matrix(
      'GET',
      `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.power_levels`,
      alice
    )) as { users?: Record<string, number> }
    expect(levels.users?.['@bob:localhost']).toBe(50)
    await expect(
      screen.getByTestId('member').filter({ hasText: '@bob:localhost' })
    ).toContainText('Moderator', { timeout: 30_000 })
  }
)
