import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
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
import { answerAsAssistant } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const CONSENT = 'app.twake.chat.assistant_consent'
const REQUEST = 'app.twake.chat.assistant_request'

test('the assistant of alice comes into her encrypted conversation with bob only once he accepts', async ({
  app,
  browser,
  screen
}) => {
  const { strangerId, stranger } = await registerStranger('bot_stranger')
  await answerAsAssistant(
    { browser },
    {
      userId: strangerId,
      deviceId: 'ASSISTANT',
      masterKey: 'none'
    }
  )
  const stamp = String(Date.now())
  const secret = await createDirectRoom('hi')
  const channel = await createRoom(`Channel ${stamp}`, 'hi')
  const bob = await login('bob')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(`/rooms/${encodeURIComponent(channel)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('header-invite-assistant')).toHaveCount(0)
  await expect(screen.getByTestId('header-favourite')).toHaveCount(0)

  await app.open(`/rooms/${encodeURIComponent(secret)}`)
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
  const own = screen.getByTestId('assistant-request-own')
  await expect(own).toContainText('You asked to bring your assistant')
  await expect(own).toContainText('Waiting for')
  expect(await membershipOf(secret, strangerId)).toBe(null)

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

  await putRoomState(bob, secret, CONSENT, '@bob:localhost', {
    assistant_id: strangerId,
    ts: Date.now(),
    accepted: false
  })
  await expect(screen.getByTestId('assistant-refused')).toBeVisible()
  await expect(own).toHaveCount(0)
  await expect(invite).toBeVisible()
  expect(await membershipOf(secret, strangerId)).toBe(null)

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

  await joinAs(stranger, secret)
  const present = screen.getByTestId('assistant-present')
  await expect(present).toContainText('Your assistant reads this conversation')
  await expect(screen.getByTestId('header-assistant')).toBeVisible()
  const title = screen.getByTestId('pane-title-button')
  await expect(title).toContainText(/bob/i)
  await expect(title).not.toContainText('bot_stranger')
  const row = browser.locator(`[data-select-id="${secret}"]`)
  await expect(row.getByTestId('room-assistant')).toBeVisible({
    timeout: 30_000
  })
  const mark = await row.getByTestId('room-assistant').boundingBox()
  expect(mark?.width).toBe(12)
  await expect(row.getByTestId('room-name')).toContainText(/bob/i)
  await expect(row.getByTestId('room-name')).not.toContainText('bot_stranger')
  await app.open(`/rooms/${encodeURIComponent(secret)}`)
  await expect(screen.getByTestId('header-assistant')).toBeVisible({
    timeout: 30_000
  })
  await expect(title).toContainText(/bob/i)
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

test('bob is asked before the assistant of alice comes in, and refuses', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen }, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(secret)}`)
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

test('in an encrypted channel, the assistant of alice comes in only once every other member accepts', async ({
  app,
  browser,
  screen
}) => {
  const assistant = await registerStranger()
  const carol = await registerStranger()
  await answerAsAssistant(
    { browser },
    {
      userId: assistant.strangerId,
      deviceId: 'ASSISTANT',
      masterKey: 'none'
    }
  )
  const channel = await createEncryptedChannel(
    `Secret channel ${String(Date.now())}`,
    { userId: carol.strangerId, token: carol.stranger }
  )
  const bob = await login('bob')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(channel)}`)
  const invite = screen.getByTestId('header-invite-assistant')
  await invite.click({ timeout: 30_000 })
  await screen.getByTestId('assistant-privacy-invite').click()
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()

  const answer = { assistant_id: assistant.strangerId, accepted: true }
  await putRoomState(bob, channel, CONSENT, '@bob:localhost', {
    ...answer,
    ts: Date.now()
  })
  await expect(screen.getByTestId('header-assistant-pending')).toBeVisible()
  expect(await membershipOf(channel, assistant.strangerId)).toBe(null)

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

test('alice says yes to the assistants of two members, and both answers stay', async ({
  app,
  browser,
  screen
}) => {
  const ofBob = await registerStranger('bot_ofbob')
  const ofCarol = await registerStranger('bot_ofcarol')
  const carol = await registerStranger()
  const channel = await createEncryptedChannel(
    `Two assistants ${String(Date.now())}`,
    { userId: carol.strangerId, token: carol.stranger }
  )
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
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(channel)}`)
  const asked = screen.getByTestId('assistant-request')
  const accepted = async (): Promise<number> => {
    const content = await readRoomState(channel, CONSENT, '@alice:localhost')
    return Object.keys((content?.answers ?? {}) as object).length
  }
  await expect(asked).toHaveCount(1, { timeout: 30_000 })
  await screen.getByTestId('assistant-request-accept').click()
  await expect.poll(accepted, { timeout: 30_000 }).toBe(1)
  await expect(asked).toContainText('stranger', { timeout: 30_000 })
  await screen.getByTestId('assistant-request-accept').click()
  await expect(asked).toHaveCount(0, { timeout: 30_000 })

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

test('where only the assistant of bob reads, a band offers alice to invite hers (D193)', async ({
  app,
  browser,
  screen
}) => {
  const ofAlice = await registerStranger('bot_ofalice')
  const ofBob = await registerStranger('bot_ofbob')
  await answerAsAssistant(
    { browser },
    {
      userId: ofAlice.strangerId,
      deviceId: 'A',
      masterKey: 'none'
    }
  )
  const secret = await createDirectRoom('hi')
  await putRoomState(await login('bob'), secret, REQUEST, '@bob:localhost', {
    assistant_id: ofBob.strangerId,
    requested: true
  })
  await inviteAs(await login('alice'), secret, ofBob.strangerId)
  await joinAs(ofBob.stranger, secret)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(secret)}`)

  const band = screen.getByTestId('assistant-present')
  await expect(band).toContainText('assistant of bob', { timeout: 30_000 })
  await expect(screen.getByTestId('assistant-invite-own')).toHaveCount(0)
  const invite = screen.getByTestId('assistant-invite-own-button')
  await expectNoAxeViolations(browser)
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

test('a request to bring an assistant in is unread on the row of bob until he answers it', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen }, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const row = browser.locator(`[data-select-id="${secret}"]`)
  await expect(row.getByTestId('unread-badge')).toBeVisible({ timeout: 30_000 })

  await app.open(`/rooms/${encodeURIComponent(secret)}`)
  await screen.getByTestId('assistant-request-refuse').click()
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('the notices of a conversation share one bar, the most urgent first, paged by arrows (D356)', async ({
  app,
  browser,
  screen
}) => {
  const ofAlice = await registerStranger('bot_ofalice')
  await answerAsAssistant(
    { browser },
    {
      userId: ofAlice.strangerId,
      deviceId: 'A',
      masterKey: 'none'
    }
  )
  const ofBob = await registerStranger('bot_ofbob')
  const alice = await login('alice')
  const bob = await login('bob')
  const secret = await createDirectRoom('hi')
  await putRoomState(bob, secret, REQUEST, '@bob:localhost', {
    assistant_id: ofBob.strangerId,
    requested: true
  })
  await inviteAs(alice, secret, ofBob.strangerId)
  await joinAs(ofBob.stranger, secret)
  await putRoomState(alice, secret, REQUEST, '@alice:localhost', {
    assistant_id: ofAlice.strangerId,
    requested: true
  })
  await putRoomState(bob, secret, CONSENT, '@bob:localhost', {
    assistant_id: ofAlice.strangerId,
    ts: Date.now() + 1000,
    accepted: false
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await app.open(`/rooms/${encodeURIComponent(secret)}`)

  const present = screen.getByTestId('assistant-present')
  const refused = screen.getByTestId('assistant-refused')
  const position = screen.getByTestId('banner-stack-position')
  await expect(position).toHaveText('1/2', { timeout: 30_000 })
  await expect(present).toBeVisible()
  await expect(refused).toHaveCount(0)
  await expectNoAxeViolations(browser)
  await screen.getByRole('button', { name: 'Next notice' }).click()
  await expect(refused).toBeVisible()
  await expect(present).toHaveCount(0)
  await expect(position).toHaveText('2/2')
  await screen.getByRole('button', { name: 'Previous notice' }).click()
  await expect(present).toBeVisible()

  await screen.getByRole('button', { name: 'Next notice' }).click()
  await refused.getByRole('button', { name: 'Close' }).click()
  await expect(present).toBeVisible()
  await expect(position).toHaveCount(0)
})
