// The status of a person (DECISION.md D54): the `status_msg` of presence,
// read where the person is shown, set from the account menu.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceMarksDirectWithBob,
  bobReadsStatusOf,
  bobSays,
  bobSetsStatus,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the status of bob shows in his profile and in the direct room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const status = `On holiday ${stamp}`
  const name = `Status ${stamp}`
  await createRoom(name, 'Back on Monday')
  await bobSetsStatus(status)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByRole('button', { name: /^View the profile of / })
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-status')
  ).toHaveText(status)

  // Its Message tile draws its icon at the size of the others (it filled
  // the tile, in black, on a phone)
  const iconSizes = await browser.evaluate(() =>
    ['profile-message', 'profile-video', 'profile-search'].map(id => {
      const svg = document.querySelector(
        `[data-testid="profile-panel"] [data-testid="${id}"] svg`
      )
      return svg ? Math.round(svg.getBoundingClientRect().width) : 0
    })
  )
  expect(iconSizes[0]).toBeGreaterThan(0)
  expect(iconSizes[0]).toBe(iconSizes[1])
  expect(iconSizes[2]).toBe(iconSizes[1])

  // Between the two of them, the header says it under his name
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-message')
    .click()
  await expect(screen.getByText(status, { exact: true }).first()).toBeVisible({
    timeout: 30_000
  })
  // Status first, then the presence, on one line (2026-10-28)
  const line = screen.getByRole('main').getByTestId('status-line')
  await expect(line.getByTestId('status-line-status')).toHaveText(status)
  await expect(line.getByTestId('status-line-presence')).toBeVisible()
  // Bob is online or was: his avatar carries a dot, hidden from readers
  await expect(
    screen.getByRole('main').getByTestId('presence-dot').first()
  ).toHaveAttribute('aria-hidden', 'true')
  // A direct message, never « 2 members »
  await expect(
    screen.getByRole('main').getByTestId('pane-header')
  ).not.toContainText('members')
  await showRoomInfo({ screen })
  const info = screen.getByTestId('info-panel')
  await expect(info).not.toContainText('2 members')
  // Its Contact info shows the status too, as his profile (one person card)
  await expect(info.getByTestId('profile-status')).toHaveText(status, {
    timeout: 30_000
  })
  await expect(info.getByTestId('profile-presence')).toBeVisible()
})

test('a new status of bob shows while his profile stays open', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Live status ${stamp}`
  await createRoom(name, 'Still there?')
  await bobSetsStatus(`Before ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByRole('button', { name: /^View the profile of / })
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-status')
  ).toHaveText(`Before ${stamp}`)

  // Read again only while shown: every 15 s with the focus, a minute without
  await bobSetsStatus(`After ${stamp}`)
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-status')
  ).toHaveText(`After ${stamp}`, { timeout: 75_000 })
})

test('in a group, the avatar of a message carries the presence of its author', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Presence group ${stamp}`
  const roomId = await createRoom(name, 'Who is around?')
  await bobSetsStatus(`Here ${stamp}`)
  await bobSays(roomId, `Me ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Me ${stamp}` })
  await expect(message.getByTestId('presence-dot')).toHaveAttribute(
    'data-state',
    'online',
    { timeout: 30_000 }
  )
})

test('in a run of messages, the avatar stands at the last one, the name at the first (D500)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Avatar run ${stamp}`
  const roomId = await createRoom(name, 'Who writes twice?')
  await bobSetsStatus(`Here ${stamp}`)
  await bobSays(roomId, `First ${stamp}`)
  await bobSays(roomId, `Second ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Second').getByTestId('presence-dot')).toBeVisible({
    timeout: 30_000
  })
  // Bob's opening message and the two others make one run (D500): the name
  // stands on the opening one, the avatar on the last, nothing in between
  const opener = screen
    .getByTestId('message')
    .filter({ hasText: 'Who writes twice?' })
  await expect(opener.getByTestId('message-author')).toHaveCount(1)
  await expect(opener.getByTestId('presence-dot')).toHaveCount(0)
  await expect(message('First').getByTestId('presence-dot')).toHaveCount(0)
  await expect(message('First').getByTestId('message-author')).toHaveCount(0)
  await expect(message('Second').getByTestId('message-author')).toHaveCount(1)
})

test('in a direct room too, the last message of a run has the avatar and the tail (D519)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Tail run ${stamp}`
  const roomId = await createRoom(name, 'Who writes twice?')
  await aliceMarksDirectWithBob(roomId)
  await bobSays(roomId, `First ${stamp}`)
  await bobSays(roomId, `Second ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  // As Twake Chat mobile: the avatar of the person, even one to one, and the
  // tail at the foot of the last bubble, never the first
  await expect(message('Second').getByTestId('bubble-tail')).toHaveCount(1, {
    timeout: 30_000
  })
  // One to one, no name: the only author button is the avatar
  await expect(message('Second').getByTestId('message-author')).toHaveCount(1)
  await expect(message('First').getByTestId('bubble-tail')).toHaveCount(0)
  await expect(message('First').getByTestId('message-author')).toHaveCount(0)
})

test('a user sets their status, then clears it', async ({
  app,
  browser,
  screen
}) => {
  const status = `In a meeting ${String(Date.now())}`
  await signIn({ app, browser, screen })

  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
  await screen.getByTestId('set-my-status').click()
  await screen.getByTestId('status-field').fill(status)
  await screen.getByTestId('status-save').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  expect(await bobReadsStatusOf('@alice:localhost')).toBe(status)

  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('set-my-status').click()
  await expect(screen.getByTestId('status-field')).toHaveValue(status)
  await screen.getByTestId('status-clear').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  expect(await bobReadsStatusOf('@alice:localhost')).toBe('')
})

// #1255 (D700): the second change in a row stalled for the rate limit of the
// server (retry_after); it applies at once now, the dialog closes and the
// status shows without waiting.
test('a second status change in a row applies at once, with no stall', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `First ${stamp}`
  const second = `Second ${stamp}`
  await signIn({ app, browser, screen })

  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
  await screen.getByTestId('set-my-status').click()
  await screen.getByTestId('status-field').fill(first)
  await screen.getByTestId('status-save').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)

  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('set-my-status').click()
  await screen.getByTestId('status-field').fill(second)
  await screen.getByTestId('status-save').click()
  // Well under the seconds the server may ask to wait
  await expect(screen.getByTestId('status-field')).toHaveCount(0, {
    timeout: 2_000
  })
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('set-my-status').click()
  await expect(screen.getByTestId('status-field')).toHaveValue(second)
  await screen.getByTestId('status-clear').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  await expect
    .poll(() => bobReadsStatusOf('@alice:localhost'), {
      timeout: 30_000
    })
    .toBe('')
})

// Bob, 2026-11-09: a status of 100 characters overflowed « Contact info »;
// 60 at most, the field counts them close to the cap
test('a status takes 60 characters at most, and the field counts them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  // 60 characters, no space in them
  const typed = `M${stamp}`.padEnd(60, 'H')
  await signIn({ app, browser, screen })

  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
  await screen.getByTestId('set-my-status').click()
  const field = screen.getByTestId('status-field')
  await expect(field).toHaveAttribute('maxlength', '60')
  await field.fill(typed)
  await expect(screen.getByText('60/60', { exact: true })).toBeVisible()
  await screen.getByTestId('status-save').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  expect(await bobReadsStatusOf('@alice:localhost')).toBe(typed)
})

test('a long status of bob with no space in it stays inside his profile', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long status ${stamp}`
  await createRoom(name, 'What does it say?')
  // Another client: the server takes 100 characters
  const status = 'MMMMHHHH'.repeat(13).slice(0, 100)
  await bobSetsStatus(status)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByRole('button', { name: /^View the profile of / })
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-status')
  ).toHaveText(status, {
    timeout: 30_000
  })
  const fits = await browser.evaluate(() => {
    const panel = document.querySelector('[data-testid="profile-panel"]')
    const text = panel?.querySelector('[data-testid="profile-status"]')
    if (!panel || !text) return null
    const outer = panel.getBoundingClientRect()
    const inner = text.getBoundingClientRect()
    return {
      isInside: inner.left >= outer.left - 1 && inner.right <= outer.right + 1,
      textScrolls: text.scrollWidth > text.clientWidth + 1,
      panelScrolls: panel.scrollWidth > panel.clientWidth + 1
    }
  })
  expect(fits).toEqual({
    isInside: true,
    textScrolls: false,
    panelScrolls: false
  })
})

test('alice sees that bob is online in his profile', async ({
  app,
  browser,
  screen
}) => {
  const name = `Presence ${String(Date.now())}`
  await createRoom(name, 'Is he here')
  // Online, with no status: the header says the presence
  await bobSetsStatus('')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByRole('button', { name: /^View the profile of / })
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-presence')
  ).toHaveText('Online', {
    timeout: 30_000
  })

  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-message')
    .click()
  await expect(screen.getByText('Online', { exact: true }).first()).toBeVisible(
    { timeout: 30_000 }
  )
})

test('the presence of bob stays shown while messages arrive, set by its poll only (D531)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Presence sync ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here?')
  await bobSetsStatus('')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByRole('button', { name: /^View the profile of / })
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-presence')
  ).toHaveText('Online', {
    timeout: 30_000
  })

  // Each message is a sync, which no longer reads the presence again
  await bobSays(roomId, 'One')
  await bobSays(roomId, 'Two')
  await expect(screen.getByText('Two', { exact: true }).first()).toBeVisible()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-presence')
  ).toHaveText('Online')
})

// Enter that confirms an IME candidate must not save (Japanese, Chinese,
// Korean). A browser test cannot drive a real IME: the keydown is the one
// Chromium sends while composing (isComposing, keyCode 229).
test('Enter that confirms an IME candidate does not save the status, a plain Enter does', async ({
  app,
  browser,
  screen
}) => {
  const status = `Composing ${Date.now()}`
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('profile-set-status').click()
  await screen.getByTestId('status-field').fill(status)

  await browser.evaluate(async () => {
    document.querySelector('[data-testid="status-field"]')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 229,
        isComposing: true,
        bubbles: true
      })
    )
    // The effect we exclude is asynchronous (a save, a server discovery):
    // wait in the page so the negative assertions below mean something.
    await new Promise(resolve => setTimeout(resolve, 2000))
  })
  await expect(screen.getByTestId('status-field')).toBeVisible()
  expect(await bobReadsStatusOf('@alice:localhost')).not.toBe(status)

  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('status-field')).toHaveCount(0, {
    timeout: 30_000
  })
})
