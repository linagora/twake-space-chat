import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  aliceDirectRoomWithStranger,
  createDirectRoom,
  createEncryptedChannel,
  createRoom,
  inviteAs,
  joinAs,
  login,
  membershipOf,
  putRoomState,
  readRoomState,
  registerStranger
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CONSENT = 'app.twake.chat.assistant_consent'
const REQUEST = 'app.twake.chat.assistant_request'

test('the assistant of alice comes into her encrypted conversation with bob only once he accepts', async fixtures => {
  const { screen, browser } = fixtures
  // A new user plays the assistant of alice: ToM, answered here, says so
  const { strangerId, stranger } = await registerStranger('bot_stranger')
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: strangerId, deviceId: 'ASSISTANT', masterKey: 'none' }
    })
  )
  const stamp = String(Date.now())
  const secret = await createDirectRoom('hi')
  const channel = await createRoom(`Channel ${stamp}`, 'hi')
  const bob = await login('bob')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // In a channel in the clear of its owner, invited from the header as from
  // the info (Dxxx); no star in any header
  await fixtures.app.open(`/rooms/${encodeURIComponent(channel)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('header-invite-assistant')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('header-favourite')).toHaveCount(0)

  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)
  const invite = screen.getByTestId('header-invite-assistant')
  await expect(invite).toHaveAttribute('aria-label', 'Invite the assistant', {
    timeout: 30_000
  })
  await invite.click()
  const dialog = screen.getByRole('dialog', {
    name: 'Bring your assistant into this conversation?'
  })
  await expect(dialog).toContainText('comes in only once each of them accepts')
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(dialog).toHaveCount(0)
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()
  // The conversation says what alice asked, and whose answer it waits for
  const own = screen.getByTestId('assistant-request-own')
  await expect(own).toContainText('You asked to bring your assistant')
  await expect(own).toContainText('Waiting for')
  expect(await membershipOf(secret, strangerId)).toBe(null)

  // Alice cancels her pending request: it is withdrawn, and she may ask again
  await screen.getByTestId('assistant-request-cancel').click()
  await expect(own).toHaveCount(0)
  await expect(invite).toBeVisible()
  await expect
    .poll(async () => {
      const content = await readRoomState(secret, REQUEST, '@alice:localhost')
      return content?.requested
    })
    .toBe(false)
  await invite.click()
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(own).toBeVisible()

  // Bob refuses: no invitation, and alice may ask again
  await putRoomState(bob, secret, CONSENT, '@bob:localhost', {
    assistant_id: strangerId,
    ts: Date.now(),
    accepted: false
  })
  await expect(screen.getByTestId('assistant-refused')).toBeVisible()
  await expect(own).toHaveCount(0)
  await expect(invite).toBeVisible()
  expect(await membershipOf(secret, strangerId)).toBe(null)

  // Asked again, then accepted: the client of alice invites it
  await invite.click()
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()
  await putRoomState(bob, secret, CONSENT, '@bob:localhost', {
    assistant_id: strangerId,
    ts: Date.now(),
    accepted: true
  })
  await expect
    .poll(() => membershipOf(secret, strangerId), { timeout: 30_000 })
    .toBe('invite')

  // Once in, it shows, and alice takes it out: her request is withdrawn
  await joinAs(stranger, secret)
  const present = screen.getByTestId('assistant-present')
  await expect(present).toContainText('Your assistant reads this conversation')
  // The conversation keeps the name of bob, its mark says the assistant is in
  await expect(screen.getByTestId('header-assistant')).toBeVisible()
  const title = screen.getByTestId('pane-title-button')
  await expect(title).toContainText('bob')
  await expect(title).not.toContainText('bot_stranger')
  // Its row in the list too, not that of another conversation
  const row = browser.locator(`[data-select-id="${secret}"]`)
  await expect(row.getByTestId('room-assistant')).toBeVisible({
    timeout: 30_000
  })
  // As small as the other marks of the row (key, pin, muted)
  const mark = await row.getByTestId('room-assistant').boundingBox()
  expect(mark?.width).toBe(12)
  await expect(row.getByTestId('room-name')).toContainText('bob')
  await expect(row.getByTestId('room-name')).not.toContainText('bot_stranger')
  // Opened again after a reload: the same name, the same mark
  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)
  await expect(screen.getByTestId('header-assistant')).toBeVisible({
    timeout: 30_000
  })
  await expect(title).toContainText('bob')
  await expect(title).not.toContainText('bot_stranger')
  await expectNoAxeViolations(browser)
  await screen.getByTestId('assistant-remove').click()
  await expect
    .poll(() => membershipOf(secret, strangerId), { timeout: 30_000 })
    .toBe('leave')
  await expect(present).toHaveCount(0)
  await expect(invite).toBeVisible()
  await expect(screen.getByTestId('header-assistant')).toHaveCount(0)
})

test('bob is asked before the assistant of alice comes in, and refuses', async fixtures => {
  const { screen } = fixtures
  const { strangerId } = await registerStranger()
  const secret = await createDirectRoom('hi')
  // Alice asks, as her client does
  await putRoomState(
    await login('alice'),
    secret,
    REQUEST,
    '@alice:localhost',
    {
      assistant_id: strangerId,
      requested: true
    }
  )
  await signIn(fixtures, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)
  const asked = screen.getByTestId('assistant-request')
  await expect(asked).toContainText('asks to bring their assistant', {
    timeout: 30_000
  })
  await expect(asked).toContainText('Do you agree?')
  await expect(screen.getByTestId('assistant-request-accept')).toHaveText('Yes')
  await screen.getByTestId('assistant-request-refuse').click()
  await expect(asked).toHaveCount(0)
  expect(await membershipOf(secret, strangerId)).toBe(null)
})

test('in an encrypted channel, the assistant of alice comes in only once every other member accepts', async fixtures => {
  const { screen, browser } = fixtures
  const assistant = await registerStranger()
  const carol = await registerStranger()
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: {
        userId: assistant.strangerId,
        deviceId: 'ASSISTANT',
        masterKey: 'none'
      }
    })
  )
  const channel = await createEncryptedChannel(
    `Secret channel ${String(Date.now())}`,
    { userId: carol.strangerId, token: carol.stranger }
  )
  const bob = await login('bob')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open(`/rooms/${encodeURIComponent(channel)}`)
  const invite = screen.getByTestId('header-invite-assistant')
  await invite.click({ timeout: 30_000 })
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()

  // Bob says yes, carol not yet: no invitation
  const answer = { assistant_id: assistant.strangerId, accepted: true }
  await putRoomState(bob, channel, CONSENT, '@bob:localhost', {
    ...answer,
    ts: Date.now()
  })
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()
  expect(await membershipOf(channel, assistant.strangerId)).toBe(null)

  // Carol says yes too: the client of alice invites it
  await putRoomState(carol.stranger, channel, CONSENT, carol.strangerId, {
    ...answer,
    ts: Date.now()
  })
  await expect
    .poll(() => membershipOf(channel, assistant.strangerId), {
      timeout: 30_000
    })
    .toBe('invite')
})

test('alice says yes to the assistants of two members, and both answers stay', async fixtures => {
  const { screen } = fixtures
  const ofBob = await registerStranger('bot_ofbob')
  const ofCarol = await registerStranger('bot_ofcarol')
  const carol = await registerStranger()
  const channel = await createEncryptedChannel(
    `Two assistants ${String(Date.now())}`,
    { userId: carol.strangerId, token: carol.stranger }
  )
  // Every member may ask and answer, as in a room where each owns it
  await putRoomState(await login('alice'), channel, 'm.room.power_levels', '', {
    events: { [REQUEST]: 0, [CONSENT]: 0 }
  })
  await putRoomState(await login('bob'), channel, REQUEST, '@bob:localhost', {
    assistant_id: ofBob.strangerId,
    requested: true
  })
  await putRoomState(carol.stranger, channel, REQUEST, carol.strangerId, {
    assistant_id: ofCarol.strangerId,
    requested: true
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open(`/rooms/${encodeURIComponent(channel)}`)
  const asked = screen.getByTestId('assistant-request')
  // One request at a time: the second shows once the first is answered
  const accepted = async (): Promise<number> => {
    const content = await readRoomState(channel, CONSENT, '@alice:localhost')
    return Object.keys((content?.answers ?? {}) as object).length
  }
  await expect(asked).toHaveCount(1, { timeout: 30_000 })
  await screen.getByTestId('assistant-request-accept').click()
  await expect.poll(accepted, { timeout: 30_000 }).toBe(1)
  // The card of the second person, not the first still on screen
  await expect(asked).toContainText('stranger', { timeout: 30_000 })
  await screen.getByTestId('assistant-request-accept').click()
  await expect(asked).toHaveCount(0, { timeout: 30_000 })

  // The yes to the second took nothing back from the first (D156)
  await expect
    .poll(
      async () => {
        const content = await readRoomState(
          channel,
          CONSENT,
          '@alice:localhost'
        )
        const answers = (content?.answers ?? {}) as Record<
          string,
          { accepted?: boolean }
        >
        return [ofBob.strangerId, ofCarol.strangerId].map(
          id => answers[id]?.accepted
        )
      },
      { timeout: 30_000 }
    )
    .toEqual([true, true])
})

test('where only the assistant of bob reads, a band offers alice to invite hers (D193)', async fixtures => {
  const { screen, browser } = fixtures
  const ofAlice = await registerStranger('bot_ofalice')
  const ofBob = await registerStranger('bot_ofbob')
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: ofAlice.strangerId, deviceId: 'A', masterKey: 'none' }
    })
  )
  const secret = await createDirectRoom('hi')
  // Bob asked, alice let it in: it reads, hers is not there
  await putRoomState(await login('bob'), secret, REQUEST, '@bob:localhost', {
    assistant_id: ofBob.strangerId,
    requested: true
  })
  await inviteAs(await login('alice'), secret, ofBob.strangerId)
  await joinAs(ofBob.stranger, secret)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)

  // One band: who reads here, and the button to bring in hers
  const band = screen.getByTestId('assistant-present')
  await expect(band).toContainText('assistant of bob', { timeout: 30_000 })
  await expect(screen.getByTestId('assistant-invite-own')).toHaveCount(0)
  const invite = screen.getByTestId('assistant-invite-own-button')
  await expectNoAxeViolations(browser)
  // The same warning as the header, then the request; nothing is written yet
  await invite.click()
  await expect(
    screen.getByRole('dialog', {
      name: 'Bring your assistant into this conversation?'
    })
  ).toBeVisible()
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()
  await expect(invite).toHaveCount(0)
})

test('a request to bring an assistant in is unread on the row of bob until he answers it', async fixtures => {
  const { screen, browser } = fixtures
  const { strangerId } = await registerStranger()
  const secret = await createDirectRoom('hi')
  await putRoomState(
    await login('alice'),
    secret,
    REQUEST,
    '@alice:localhost',
    {
      assistant_id: strangerId,
      requested: true
    }
  )
  await signIn(fixtures, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const row = browser.locator(`[data-select-id="${secret}"]`)
  await expect(row.getByTestId('unread-badge')).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open(`/rooms/${encodeURIComponent(secret)}`)
  await screen.getByTestId('assistant-request-refuse').click()
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('the notices of a conversation share one bar, the most urgent first, paged by arrows (D356)', async fixtures => {
  const { screen, browser } = fixtures
  const ofAlice = await registerStranger('bot_ofalice')
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: ofAlice.strangerId, deviceId: 'A', masterKey: 'none' }
    })
  )
  // Someone outside her contacts refuses her assistant: two notices
  const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
  await putRoomState(
    await login('alice'),
    roomId,
    REQUEST,
    '@alice:localhost',
    {
      assistant_id: ofAlice.strangerId,
      requested: true
    }
  )
  await putRoomState(stranger, roomId, CONSENT, strangerId, {
    assistant_id: ofAlice.strangerId,
    ts: Date.now() + 1000,
    accepted: false
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)

  // The refusal shows, the offer to add the contact waits behind it
  const refused = screen.getByTestId('assistant-refused')
  await expect(refused).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('add-contact-banner')).toHaveCount(0)
  const position = screen.getByTestId('banner-stack-position')
  await expect(position).toHaveText('1/2')
  await expectNoAxeViolations(browser)
  await screen.getByRole('button', { name: 'Next notice' }).click()
  await expect(screen.getByTestId('add-contact-banner')).toBeVisible()
  await expect(refused).toHaveCount(0)
  await expect(position).toHaveText('2/2')
  await screen.getByRole('button', { name: 'Previous notice' }).click()
  await expect(refused).toBeVisible()

  // Closed, the refusal gives its place to the next, alone without arrows
  await refused.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByTestId('add-contact-banner')).toBeVisible()
  await expect(position).toHaveCount(0)
})
