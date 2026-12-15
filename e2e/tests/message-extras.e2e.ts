import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  alicePins,
  aliceSays,
  aliceSaysFormatted,
  bobBroadcastAliceJoined,
  bobReacts,
  bobReads,
  bobReadsAll,
  bobReadsLastContent,
  bobSays,
  createRoom,
  createSpaceWithChannel
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user pins a message, finds it from the banner and the info panel, then unpins it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Pins ${String(Date.now())}`
  await createRoom(name, 'remember this')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'remember this'
  })

  // The toolbar follows the bubble, not the empty width of its row
  const opacity = (): Promise<string> =>
    browser.evaluate(text => {
      const row = [
        ...document.querySelectorAll('[data-testid="message"]')
      ].find(element => element.textContent?.includes(text))
      const bar = row?.querySelector('[data-message-toolbar]')
      return bar ? getComputedStyle(bar).opacity : 'none'
    }, 'remember this')
  await expect(message).toBeVisible({ timeout: 30_000 })
  // A click leaves the focus in the message: the « … » still goes with the
  // pointer
  await message.getByText('remember this').click()
  await screen.getByTestId('composer-input').hover()
  await expect.poll(opacity).toBe('0')
  // The pointer coming from the side finds the « … » where it will show
  await message.getByTestId('message-toolbar').hover()
  await expect.poll(opacity).toBe('1')
  await screen.getByTestId('composer-input').hover()
  await expect.poll(opacity).toBe('0')

  await message.getByTestId('message-hover').hover()
  await expect.poll(opacity).toBe('1')
  await message.getByTestId('message-more').click()
  // The menu takes the focus and the pointer: the « … » stays under it
  await expect(message.getByTestId('message-more')).toHaveAttribute(
    'aria-expanded',
    'true'
  )
  const menu = await browser.evaluate(() => {
    const more = document.querySelector(
      '[data-testid="message-more"][aria-expanded="true"]'
    )
    const bar = more?.closest('[data-message-toolbar]')
    if (!bar) throw new Error('no toolbar')
    const icons = (testId: string): number =>
      document.querySelectorAll(`[data-testid="${testId}"] svg`).length
    return {
      opacity: getComputedStyle(bar).opacity,
      // An icon on every item (D154)
      pin: icons('message-pin')
    }
  })
  expect(menu).toEqual({ opacity: '1', pin: 1 })
  await screen.getByTestId('message-pin').click()

  // Under the header: « Pinned message », its text, one segment on the
  // left, no counter (A3, Clément, 2026-11-28), and the list icon on the
  // right again (Clément, 2026-11-29)
  const banner = screen.getByTestId('pinned-banner')
  await expect(banner).toContainText('Pinned message')
  await expect(banner).toContainText('remember this')
  await expect(banner).not.toContainText('1/1')
  await expect(banner.getByTestId('pinned-segment')).toHaveCount(1)
  await expect(
    screen.getByRole('button', { name: 'All pinned messages' })
  ).toBeVisible()
  // A pin before the time, inside the bubble (D183)
  await expect(message.getByTestId('message-pin-mark')).toBeVisible()
  await expectNoAxeViolations(browser)
  // One pin too: a click on the banner opens the pane of the pins, no menu
  // (Clément, 2026-11-29); a click on its card goes to the message
  await banner.click()
  await expect(screen.getByRole('menu')).toHaveCount(0)
  const card = screen.getByTestId('pinned-view-item')
  await expect(card).toHaveCount(1, { timeout: 30_000 })
  await card.getByText('remember this').click()
  await expect(message).toHaveAttribute('data-highlighted', 'true')
  await screen.getByTestId('pinned-view-back').click()
  await expect(card).toHaveCount(0)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('pinned-messages')).toContainText(
    'remember this'
  )
  await screen.getByTestId('info-back').click()

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()
  await expect(banner).toHaveCount(0)
  await expect(message.getByTestId('message-pin-mark')).toHaveCount(0)
})

test('several messages stay pinned: the banner goes through them, every one shows its pin, unpinning one keeps the others', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Multi pins ${stamp}`
  const roomId = await createRoom(name, `first ${stamp}`)
  await aliceSays(roomId, `second ${stamp}`)
  await aliceSays(roomId, `third ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const row = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  const toggle = async (text: string): Promise<void> => {
    await expect(row(text)).toBeVisible({ timeout: 30_000 })
    await row(text).getByTestId('message-hover').hover()
    await row(text).getByTestId('message-more').click()
    await screen.getByTestId('message-pin').click()
  }
  // Two pins in a row, the second before the first came back from the sync
  await toggle('first')
  await toggle('second')
  await expect(row('first').getByTestId('message-pin-mark')).toBeVisible()
  await expect(row('second').getByTestId('message-pin-mark')).toBeVisible()
  await expect(row('third').getByTestId('message-pin-mark')).toHaveCount(0)
  const banner = screen.getByTestId('pinned-banner')
  // The last pinned first, « Pinned message » and « 1/2 », a segment per
  // pin, the first active (A3, Clément, 2026-11-28)
  await expect(banner).toContainText(`second ${stamp}`)
  await expect(banner).toContainText('Pinned message')
  await expect(banner).toContainText('1/2')
  const segments = banner.getByTestId('pinned-segment')
  await expect(segments).toHaveCount(2)
  await expect(segments.nth(0)).toHaveAttribute('aria-current', 'true')
  // Several: a click on the banner opens every pin in the side pane, no
  // quick menu (Clément, 2026-11-29, reverses M1)
  await banner.click()
  await expect(screen.getByRole('menu')).toHaveCount(0)
  const items = screen.getByTestId('pinned-view-item')
  await expect(items).toHaveCount(2, { timeout: 30_000 })
  await expectNoAxeViolations(browser)
  // One card per pin, the count in the title, each numbered as in the
  // banner: the last pinned is 1 (option A, Clément, 2026-11-28)
  await expect(
    screen.getByTestId('pane-header').getByRole('heading', { level: 1 })
  ).toHaveText('Pinned · 2')
  const card = (text: string) => items.filter({ hasText: `${text} ${stamp}` })
  await expect(card('second').getByText('1', { exact: true })).toBeVisible()
  await expect(card('first').getByText('2', { exact: true })).toBeVisible()
  await expect(card('first')).toContainText(/alice/i)
  // A click on the card itself goes to its message: the banner follows
  // (Clément, 2026-11-29)
  await card('first').getByText(`first ${stamp}`).click()
  await expect(row('first')).toHaveAttribute('data-highlighted', 'true')
  await expect(banner).toContainText(`first ${stamp}`)
  await expect(banner).toContainText('2/2')
  await expect(segments.nth(1)).toHaveAttribute('aria-current', 'true')
  // « Go to message » of a card: the banner follows too (ui-auditor,
  // 2026-11-28)
  await card('second').getByRole('button', { name: 'Go to message' }).click()
  await expect(row('second')).toHaveAttribute('data-highlighted', 'true')
  await expect(banner).toContainText(`second ${stamp}`)
  await expect(banner).toContainText('1/2')
  await expect(segments.nth(0)).toHaveAttribute('aria-current', 'true')
  // Back closes the pane: the user never opened the Group info
  await screen.getByTestId('pinned-view-back').click()
  await expect(items).toHaveCount(0)
  await expect(screen.getByTestId('pinned-messages')).toHaveCount(0)
  // The list icon on the right of the banner opens the pane again
  await screen.getByRole('button', { name: 'All pinned messages' }).click()
  await expect(items).toHaveCount(2, { timeout: 30_000 })
  await screen.getByTestId('pinned-view-back').click()
  await expect(items).toHaveCount(0)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('pinned-messages')).toContainText(
    new RegExp(`first ${stamp}`, 'i')
  )
  await expect(screen.getByTestId('pinned-messages')).toContainText(
    new RegExp(`second ${stamp}`, 'i')
  )
  await screen.getByTestId('info-back').click()
  await toggle('first')
  await expect(row('first').getByTestId('message-pin-mark')).toHaveCount(0)
  await expect(row('second').getByTestId('message-pin-mark')).toBeVisible()
  await expect(banner).toContainText(`second ${stamp}`)
})

test('a reply pinned in its thread shows its pin there, and the banner opens the thread at it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread pin ${stamp}`
  const roomId = await createRoom(name, `root ${stamp}`)
  const rootId = await bobSays(roomId, `asking ${stamp}`)
  await bobSays(roomId, `the answer ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('message')
    .filter({ hasText: `asking ${stamp}` })
    .getByTestId('thread-card')
    .click()
  const thread = screen.getByTestId('thread-panel')
  const reply = thread
    .getByTestId('message')
    .filter({ hasText: `the answer ${stamp}` })
  await expect(reply).toBeVisible({ timeout: 30_000 })
  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()
  await expect(reply.getByTestId('message-pin-mark')).toBeVisible()
  const banner = screen.getByTestId('pinned-banner')
  await expect(banner).toContainText(`the answer ${stamp}`)

  // Closed, the thread opens again from the banner, at the reply: the
  // banner opens the pane, its card goes to the reply (Clément, 2026-11-29)
  await thread.getByLabel('Close').click()
  await expect(thread).toHaveCount(0)
  await banner.click()
  await screen
    .getByTestId('pinned-view-item')
    .filter({ hasText: `the answer ${stamp}` })
    .getByText(`the answer ${stamp}`)
    .click()
  await expect(reply).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
  const shown = await reply.boundingBox()
  const height = await browser.evaluate(() => window.innerHeight)
  expect(shown !== null && shown.y >= 0 && shown.y < height).toBe(true)

  await reply.getByTestId('message-hover').hover()
  await reply.getByTestId('message-more').click()
  await screen.getByTestId('message-pin').click()
  await expect(banner).toHaveCount(0)
  await expect(reply.getByTestId('message-pin-mark')).toHaveCount(0)
})

test('a pin far back is scrolled to from the pane of the pins, each time', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Far pin ${stamp}`
  const roomId = await createRoom(name, 'Start of the story')
  const pinnedId = await bobSays(roomId, `the far pin ${stamp}`)
  // Two pages of history after it: out of what the room first loads
  for (let index = 0; index < 60; index += 1) {
    await bobSays(roomId, `later ${String(index)}`)
  }
  await alicePins(roomId, [pinnedId])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const banner = screen.getByTestId('pinned-banner')
  await expect(banner).toContainText(`the far pin ${stamp}`, {
    timeout: 30_000
  })
  // Whether the pinned message is inside the timeline, on the screen
  const onScreen = (): Promise<boolean> =>
    browser.evaluate((wanted: string) => {
      const timeline = document.querySelector('[data-testid="timeline"]')
      const message = [
        ...document.querySelectorAll('[data-testid="message"]')
      ].find(element => element.textContent?.includes(wanted))
      if (!timeline || !message) return false
      const box = message.getBoundingClientRect()
      const view = timeline.getBoundingClientRect()
      return box.bottom > view.top && box.top < view.bottom
    }, `the far pin ${stamp}`)
  // Read back while it loads, and still there once the pages settled
  const staysOnScreen = async (): Promise<void> => {
    await expect.poll(onScreen, { timeout: 30_000 }).toBe(true)
    await browser.evaluate(
      () => new Promise(resolve => setTimeout(() => resolve(true), 1500))
    )
    expect(await onScreen()).toBe(true)
  }

  // The banner opens the pane of the pins, its card goes to the message
  // (Clément, 2026-11-29); the pane may give way once it is shown
  const goToPin = async (): Promise<void> => {
    const card = screen
      .getByTestId('pinned-view-item')
      .filter({ hasText: `the far pin ${stamp}` })
    if ((await card.count()) === 0) await banner.click()
    await card.getByText(`the far pin ${stamp}`).click()
  }

  await goToPin()
  await staysOnScreen()

  // The reader goes back down; the same pin brings them back to it
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
    return true
  })
  await expect.poll(onScreen).toBe(false)
  await goToPin()
  await staysOnScreen()
})

test('a user forwards a message to another conversation', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const from = `From ${stamp}`
  const to = `To ${stamp}`
  await createRoom(from, `worth sharing ${stamp}`)
  const toRoomId = await createRoom(to, 'waiting for news')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, from)
  const message = screen.getByTestId('message').filter({
    hasText: `worth sharing ${stamp}`
  })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-forward').click()
  await screen.getByTestId('forward-filter').fill(to)
  await screen.getByTestId('forward-room').filter({ hasText: to }).click()
  await screen.getByTestId('forward-send').click()

  const notice = screen.getByTestId('message-notice')
  await expect(notice).toContainText(`Forwarded to ${to}`)
  await expect
    .poll(() => bobReads(toRoomId))
    .toContain(`worth sharing ${stamp}`)
  await expect(notice).toHaveCount(0, { timeout: 10_000 })

  // The original stays a message somebody wrote
  await expect(message.getByTestId('message-forwarded-mark')).toHaveCount(0)
  // Every reader is told: the mark goes with the message, and says nothing
  // of where it comes from (MSC2723 names the room and the sender)
  await expect
    .poll(() => bobReadsLastContent(toRoomId))
    .toMatchObject({ 'app.twake.chat.forwarded': {} })
  await expect
    .poll(async () => {
      const sent = await bobReadsLastContent(toRoomId)
      return 'm.forwarded' in sent || 'com.famedly.app.forwarded' in sent
    })
    .toBe(false)
  // Where it arrives, the copy says it is forwarded
  await openRoom({ screen }, to)
  const copy = screen.getByTestId('message').filter({
    hasText: `worth sharing ${stamp}`
  })
  await expect(copy.getByTestId('message-forwarded-mark')).toContainText(
    'Forwarded message'
  )
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: 'waiting for news' })
      .getByTestId('message-forwarded-mark')
  ).toHaveCount(0)
})

test('a user forwards a message to several conversations at once (D234)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const from = `FromMany ${stamp}`
  const one = `ToOne ${stamp}`
  const two = `ToTwo ${stamp}`
  await createRoom(from, `for many ${stamp}`)
  const oneId = await createRoom(one, 'waiting')
  const twoId = await createRoom(two, 'waiting')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, from)
  const message = screen.getByTestId('message').filter({
    hasText: `for many ${stamp}`
  })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-forward').click()
  await screen.getByTestId('forward-filter').fill(`${stamp}`)
  const rows = screen.getByTestId('forward-room')
  await expect(screen.getByTestId('forward-send')).toBeDisabled()
  await rows.filter({ hasText: one }).click()
  await rows.filter({ hasText: two }).click()
  await expect(rows.filter({ hasText: one })).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await screen.getByTestId('forward-send').click()
  await expect.poll(() => bobReads(oneId)).toContain(`for many ${stamp}`)
  await expect.poll(() => bobReads(twoId)).toContain(`for many ${stamp}`)
})

test('the forward list names the space of a channel beside it, and finds the channel by that name', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const from = `FromSpace ${stamp}`
  const channel = `Desk ${stamp}`
  const alpha = `Alpha ${stamp}`
  const beta = `Beta ${stamp}`
  await createRoom(from, `to a channel ${stamp}`)
  // Two channels of the same name, each in its own space
  await createSpaceWithChannel(alpha, channel)
  await createSpaceWithChannel(beta, channel)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, from)
  const message = screen.getByTestId('message').filter({
    hasText: `to a channel ${stamp}`
  })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-forward').click()

  const rows = screen.getByTestId('forward-room')
  await screen.getByTestId('forward-filter').fill(channel)
  await expect(rows.filter({ hasText: `${channel} (${alpha})` })).toBeVisible({
    timeout: 30_000
  })
  await expect(rows.filter({ hasText: `${channel} (${beta})` })).toBeVisible()
  // Typing the space name lists its channel, not the one of the other space
  await screen.getByTestId('forward-filter').fill(alpha)
  await expect(rows.filter({ hasText: `${channel} (${alpha})` })).toBeVisible()
  await expect(rows.filter({ hasText: `(${beta})` })).toHaveCount(0)

  await rows.filter({ hasText: `${channel} (${alpha})` }).click()
  await screen.getByTestId('forward-send').click()
  await expect(screen.getByTestId('message-notice')).toContainText(
    `Forwarded to ${channel} (${alpha})`
  )
})

test('the hover of a message offers reply then the menu; a right click and the fixed reactions (D234)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hover ${String(Date.now())}`
  await createRoom(name, 'hover me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({ hasText: 'hover me' })
  const hover = message.getByTestId('message-hover')
  await hover.hover()
  // Reply first, then « Start a thread » (Clément, 2026-11-20), then « … »:
  // no forward, no assistant button
  const buttons = message.getByTestId('message-toolbar').getByRole('button')
  await expect(buttons).toHaveCount(3)
  await expect(buttons.first()).toHaveAttribute(
    'data-testid',
    'message-reply-quick'
  )
  await expect(buttons.nth(1)).toHaveAttribute(
    'data-testid',
    'message-start-thread-quick'
  )
  await expect(buttons.last()).toHaveAttribute('data-testid', 'message-more')
  await expect(message.getByTestId('message-forward-quick')).toHaveCount(0)
  // The pointer changes no background
  expect(
    await browser.evaluate(
      () =>
        getComputedStyle(
          document.querySelector('[data-testid="message-hover"]:hover') ??
            document.body
        ).backgroundColor
    )
  ).toBe('rgba(0, 0, 0, 0)')

  // A right click opens the same menu, with the fixed reactions
  // (the runner has no right click: the event it would send, at 300, 300)
  await browser.evaluate(() => {
    document.querySelector('[data-testid="message-hover"]')?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 300
      })
    )
  })
  await expect(screen.getByTestId('message-forward')).toBeVisible()
  const quick = screen.getByTestId('message-menu-quick')
  await expect(quick.getByRole('button')).toHaveCount(7)
  await expect(quick.getByRole('button').first()).toHaveAccessibleName(/💜/)
  // Under the pointer
  expect(
    await browser.evaluate(() => {
      const box = document
        .querySelector('[data-testid="message-menu-quick"]')
        ?.getBoundingClientRect()
      return box ? Math.round(box.left) : -1
    })
  ).toBeGreaterThanOrEqual(290)

  // A reaction of the menu opened by a right click closes it
  await quick.getByRole('button').first().click()
  await expect(screen.getByTestId('message-forward')).toHaveCount(0)
  await expect(quick).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

test('a user reports a message of someone else', async ({
  app,
  browser,
  screen
}) => {
  const name = `Report ${String(Date.now())}`
  await createRoom(name, 'something rude')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'something rude'
  })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-report').click()
  await screen.getByTestId('report-reason').fill('Not nice')
  await screen.getByTestId('confirm-report').click()

  const notice = screen.getByTestId('message-notice')
  await expect(notice).toContainText('Message reported')
  // It stays until read, and closes at will
  await notice.getByRole('button', { name: 'Close' }).click()
  await expect(notice).toHaveCount(0)
})

const REPORT = '**/_matrix/client/*/rooms/*/report/**'

test('a report that fails keeps its dialog open, says so, and goes through on a second try', async ({
  app,
  browser,
  screen
}) => {
  const name = `Report again ${String(Date.now())}`
  await createRoom(name, 'something rude again')
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page see its requests
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'something rude again'
  })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-report').click()
  await screen.getByTestId('report-reason').fill('Not nice')
  await browser.route(REPORT, route => route.abort())
  await screen.getByTestId('confirm-report').click()

  const notice = screen.getByTestId('message-notice')
  await expect(notice).toContainText(
    'The action failed. The server did not accept the request.',
    { timeout: 30_000 }
  )
  // The dialog stays, with the reason typed, to try again
  await expect(
    screen.getByRole('dialog', { name: 'Report this message' })
  ).toBeVisible()
  await expect(screen.getByTestId('report-reason')).toHaveValue('Not nice')

  await browser.unroute(REPORT)
  await screen.getByTestId('confirm-report').click()
  await expect(notice).toContainText('Message reported', { timeout: 30_000 })
  await expect(
    screen.getByRole('dialog', { name: 'Report this message' })
  ).toHaveCount(0)
})

test('↑ corrects the last message, its history shows both texts, and « Seen by » names the reader', async ({
  app,
  browser,
  screen
}) => {
  const name = `Edit ${String(Date.now())}`
  const roomId = await createRoom(name, 'say something')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const composer = screen.getByTestId('composer-input')
  await composer.fill('first take')
  await browser.keyboard.press('Enter')
  const mine = screen.getByTestId('message').filter({ hasText: 'first take' })
  await expect(mine).toBeVisible()

  // An empty composer: ↑ brings the last message back to correct it
  await composer.click()
  await browser.keyboard.press('ArrowUp')
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  await composer.fill('second take')
  await browser.keyboard.press('Enter')
  const edited = screen.getByTestId('message').filter({
    hasText: 'second take'
  })
  await expect(edited).toContainText('(edited)')

  await edited.getByTestId('message-hover').hover()
  await edited.getByTestId('message-more').click()
  await screen.getByTestId('message-versions-open').click()
  const versions = screen.getByTestId('message-versions')
  await expect(versions).toContainText('first take')
  await expect(versions).toContainText('second take')
  await browser.keyboard.press('Escape')

  // Bob reads it: « 1 Seen » opens a submenu that names him (Telegram flow)
  await bobReadsAll(roomId)
  const seen = screen.getByTestId('message-seen')
  await expect
    .poll(async () => {
      await edited.getByTestId('message-hover').hover()
      await edited.getByTestId('message-more').click()
      if (await seen.isVisible()) return true
      await browser.keyboard.press('Escape')
      return false
    })
    .toBe(true)
  await expect(seen).toContainText('1 Seen')
  await seen.focus()
  await browser.keyboard.press('ArrowRight')
  await expect(screen.getByTestId('message-seen-row')).toContainText(/bob/i)
  // Escape closes the submenu only, the menu stays
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('message-seen-row')).toHaveCount(0)
  await expect(seen).toBeVisible()
  await expectNoAxeViolations(browser)
  // A row opens the profile of the reader
  await seen.click()
  await screen.getByTestId('message-seen-row').first().click()
  await expect
    .poll(async () => decodeURIComponent(await browser.url()))
    .toContain('user=@bob:localhost')

  // A reaction says who gave it
  await edited.getByTestId('message-hover').hover()
  await edited.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).first().click()
  await expect(edited.getByTestId('reaction')).toHaveAttribute(
    'title',
    /alice/i
  )
})

test('who has read shows under the newest message each one read, in the style of the settings (D470)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Seen ${String(Date.now())}`
  const roomId = await createRoom(name, 'say something')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const composer = screen.getByTestId('composer-input')
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: text })
  await composer.fill('read me first')
  await browser.keyboard.press('Enter')
  await expect(message('read me first')).toBeVisible()

  // Off by default: the ticks alone
  await bobReadsAll(roomId)
  await expect(message('read me first').getByTestId('read-ticks')).toBeVisible()
  await expect(screen.getByTestId('seen-by')).toHaveCount(0)
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-avatars').click()
  await openRoom({ screen }, name)

  // Avatars: Bob's comes under the message he read, as it happens
  const seen = message('read me first').getByTestId('seen-by')
  await expect(seen).toHaveAttribute('data-variant', 'avatars')
  await expect(seen.getByRole('img', { name: /seen by bob/i })).toBeVisible()

  // A newer message he has not read leaves him where he stopped, then he moves
  await composer.fill('read me next')
  await browser.keyboard.press('Enter')
  await expect(message('read me next')).toBeVisible()
  await expect(message('read me next').getByTestId('seen-by')).toHaveCount(0)
  await bobReadsAll(roomId)
  await expect(message('read me next').getByTestId('seen-by')).toBeVisible()
  await expect(seen).toHaveCount(0)
  await expectNoAxeViolations(browser)

  // Nothing to press under the message: the « Seen » submenu lists them (D486)
  const under = message('read me next').getByTestId('seen-by')
  await expect(under.getByRole('img', { name: /seen by bob/i })).toBeVisible()
  await expect(under.getByRole('button')).toHaveCount(0)

  // Names, then back to the ticks alone, the default
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-names').click()
  await openRoom({ screen }, name)
  await expect(message('read me next').getByTestId('seen-by')).toContainText(
    /seen by bob/i
  )
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-ticks').click()
  await openRoom({ screen }, name)
  await expect(message('read me next')).toBeVisible()
  await expect(screen.getByTestId('seen-by')).toHaveCount(0)
})

test('with all on the left, the read tick and the seen avatars share one left line under the message', async ({
  app,
  browser,
  screen
}) => {
  const name = `SeenLeft ${String(Date.now())}`
  const roomId = await createRoom(name, 'say something')
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-avatars').click()
  await openRoom({ screen }, name)
  const mine = screen.getByTestId('message').filter({ hasText: 'left ticks' })
  await screen.getByTestId('composer-input').fill('left ticks')
  await browser.keyboard.press('Enter')
  await expect(mine).toBeVisible()
  await bobReadsAll(roomId)

  const seen = mine.getByTestId('seen-by')
  const ticks = mine.getByTestId('read-ticks')
  await expect(seen).toBeVisible({ timeout: 30_000 })
  // The tick is not in the header, with the time
  await expect(
    mine.getByTestId('message-header').getByTestId('read-ticks')
  ).toHaveCount(0)
  // One line under the text, on the left: same row, tick first
  const text = (await mine.getByText('left ticks').boundingBox())!
  const tick = (await ticks.boundingBox())!
  const avatars = (await seen.boundingBox())!
  const row = (await mine.boundingBox())!
  expect(tick.y).toBeGreaterThanOrEqual(text.y + text.height - 1)
  expect(
    Math.abs(tick.y + tick.height / 2 - (avatars.y + avatars.height / 2))
  ).toBeLessThan(12)
  expect(tick.x).toBeLessThan(avatars.x)
  expect(avatars.x).toBeLessThan(row.x + row.width / 2)
  await expectNoAxeViolations(browser)
})

test('the « … » of a short message stays inside the conversation, from either side', async ({
  app,
  browser,
  screen
}) => {
  const name = `Short ${String(Date.now())}`
  const roomId = await createRoom(name, 'ok')
  await bobSays(roomId, 'k')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  for (const text of ['ok', 'k']) {
    await screen
      .getByTestId('message')
      .filter({ hasText: text })
      .last()
      .getByTestId('message-hover')
      .hover()
    const sticksOut = await browser.evaluate(() => {
      const pane = document
        .querySelector('[data-testid="timeline"]')
        ?.getBoundingClientRect()
      const bar = [...document.querySelectorAll('[data-message-toolbar]')].find(
        element => getComputedStyle(element).opacity === '1'
      )
      const rect = bar?.getBoundingClientRect()
      if (!pane || !rect) throw new Error('no toolbar shown')
      return rect.left < pane.left || rect.right > pane.right
    })
    expect(sticksOut).toBe(false)
  }
})

test('in a broadcast room, a member who may not post gets no message field', async ({
  app,
  browser,
  screen
}) => {
  const name = `Broadcast ${String(Date.now())}`
  await bobBroadcastAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    'Announcements only',
    { timeout: 30_000 }
  )
  // The server would refuse her message (403): she is told so instead
  const input = screen.getByTestId('cannot-post').getByTestId('composer-input')
  await expect(input).toHaveAttribute('aria-placeholder', /Only moderators/)
  await expect(input).toBeDisabled()
})

test('a search of a conversation shows the messages found one by one, from a bar under its header', async ({
  app,
  browser,
  screen
}) => {
  const name = `Find ${String(Date.now())}`
  const roomId = await createRoom(name, 'Coffee at nine?')
  await bobSays(roomId, 'Some tea first')
  await bobSays(roomId, 'Then coffee again')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('coffee')
  await panel.getByTestId('room-search').press('Enter')

  // The letters searched are in bold in the results
  await expect(
    panel.getByTestId('search-result').first().getByTestId('highlight')
  ).toHaveText(/coffee/i)

  // The newest message found is shown at once, the bar counts them
  const newest = screen
    .getByTestId('message')
    .filter({ hasText: 'Then coffee again' })
  const oldest = screen
    .getByTestId('message')
    .filter({ hasText: 'Coffee at nine?' })
  const position = screen.getByTestId('search-match-position')
  await expect(newest).toHaveAttribute('data-highlighted', 'true')

  // A result of the list opens its message: the conversation takes the
  // place of the info panel
  await panel.getByTestId('search-result').last().click()
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)
  await expect(position).toHaveText('2 of 2')
  await expect(oldest).toHaveAttribute('data-highlighted', 'true')
  await expect(screen.getByTestId('search-match-older')).toBeDisabled()

  // ↓ goes to the newer one, ↑ back
  await screen.getByTestId('search-match-newer').click()
  await expect(position).toHaveText('1 of 2')
  await expect(newest).toHaveAttribute('data-highlighted', 'true')
  await screen.getByTestId('search-match-older').click()
  await expect(position).toHaveText('2 of 2')

  await screen.getByTestId('search-match-close').click()
  await expect(screen.getByTestId('search-match-bar')).toHaveCount(0)
  // The search is over: nothing of it holds the conversation
  await expect
    .poll(async () => (await browser.url()).includes('event='))
    .toBe(false)
  await expect(newest).not.toHaveAttribute('data-highlighted', 'true')
})

test('a call asked for leaves a reader who left a search result at the bottom', async ({
  app,
  browser,
  screen
}) => {
  const name = `Stay ${String(Date.now())}`
  const roomId = await createRoom(name, 'Needle far up')
  for (const index of [1, 2, 3, 4, 5, 6, 7, 8]) {
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour\nfive\nsix`)
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('needle')
  await panel.getByTestId('room-search').press('Enter')
  await expect(screen.getByTestId('search-match-bar')).toBeVisible()

  const jump = screen.getByTestId('jump-to-latest')
  await jump.click()
  await expect(jump).toHaveCount(0)

  // `call=start` joins the search still in the address
  await screen.getByTestId('header-search').click()
  await screen.getByTestId('info-panel').getByTestId('info-video').click()
  await expect(jump).toHaveCount(0)
})

test('a new channel greets with the mascot and what the group offers', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(`Empty ${String(Date.now())}`)
  await screen.getByTestId('create-submit').click()

  const empty = screen.getByTestId('empty-conversation')
  await expect(empty).toContainText('Congratulations on your new chat!', {
    timeout: 30_000
  })
  // What the group offers, as the Figma card; in the clear, no encryption
  await expect(empty).toContainText('Persistent chat history')
  await expect(empty).toContainText('Admins with different rights')
  await expect(empty).not.toContainText('End-to-end encrypted messages')
  // The card is no longer a button (D397): the field stays where it is
  await expect(screen.getByTestId('composer-input')).toBeVisible()
})

test('the avatar and the « … » stand at the foot of the bubble, the menu above', async ({
  app,
  browser,
  screen
}) => {
  const name = `Foot ${String(Date.now())}`
  await createRoom(name, 'liked words')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'liked words'
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).click()
  await expect(message.getByTestId('reaction')).toContainText('👍')

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  const place = await browser.evaluate(() => {
    const more = document.querySelector(
      '[data-testid="message-more"][aria-expanded="true"]'
    )
    const row = more?.closest('[data-testid="message"]')
    if (!more || !row) throw new Error('no open menu')
    const rect = (selector: string): DOMRect => {
      const element = row.querySelector(selector)
      if (!element) throw new Error(`no ${selector}`)
      return element.getBoundingClientRect()
    }
    const bubble = rect('[data-testid="message-bubble"]')
    const avatar = rect('[data-testid="message-author"]')
    const dots = more.getBoundingClientRect()
    const hover = rect('[data-testid="message-hover"]')
    const menu = document
      .querySelector('[data-testid="message-pin"]')
      ?.closest('.MuiPaper-root')
      ?.getBoundingClientRect()
    return {
      // Not on the reactions under the bubble
      avatarAtFoot: Math.abs(avatar.bottom - bubble.bottom) <= 1,
      dotsAtFoot:
        dots.bottom <= bubble.bottom + 1 && dots.bottom > bubble.bottom - 12,
      dotsInHighlight: dots.left >= hover.left && dots.right <= hover.right,
      menuAbove: menu ? menu.bottom <= dots.top + 1 : false
    }
  })
  expect(place).toEqual({
    avatarAtFoot: true,
    dotsAtFoot: true,
    dotsInHighlight: true,
    menuAbove: true
  })
})

// Clément, 2026-11-23: one pill per emoji, its count only when more than one
// person gave it (reverses the one pill of D738); a click on one's own pill
// takes it back; the quick reaction the user gave is pressed
test('reactions are one pill per emoji: two emojis two pills with no count, the same emoji one pill « 👍 2 », a click on one’s own takes it back', async ({
  app,
  browser,
  screen
}) => {
  const name = `Chips ${String(Date.now())}`
  const roomId = await createRoom(name, 'hello')
  const eventId = await aliceSays(roomId, 'react to me')
  await bobReacts(roomId, eventId, '😲')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'react to me'
  })
  const pills = message.getByTestId('reaction')
  const pill = (emoji: string) =>
    message.getByTestId('reaction').filter({ hasText: emoji })
  // One person: the emoji alone, no « 1 », no face, not the user's
  await expect(pills).toHaveCount(1, { timeout: 30_000 })
  await expect(pill('😲')).toHaveText(/^\s*😲\s*$/)
  await expect(pill('😲')).toHaveAttribute('aria-pressed', 'false')
  await expect(message.getByTestId('reaction-avatars')).toHaveCount(0)

  // Alice gives another emoji from the quick row: two pills, no total
  await message.getByTestId('message-hover').hover()
  await message
    .getByTestId('message-hover-reactions')
    .getByRole('button', { name: 'React with 👍' })
    .click()
  await expect(pills).toHaveCount(2, { timeout: 30_000 })
  await expect(pill('👍')).toHaveText(/^\s*👍\s*$/)
  await expect(message.getByTestId('reactions')).not.toContainText('2')
  await expect(pill('👍')).toHaveAttribute('aria-pressed', 'true')
  await expect(pill('😲')).toHaveAttribute('aria-pressed', 'false')

  // The quick row says which one she gave
  await message.getByTestId('message-hover').hover()
  const row = message.getByTestId('message-hover-reactions')
  await expect(
    row.getByRole('button', { name: 'React with 👍' })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    row.getByRole('button', { name: 'React with 😂' })
  ).toHaveAttribute('aria-pressed', 'false')

  // Her own pill is tinted, opaque over the bubble, with a border of its own
  await browser.mouse.move(0, 0)
  const paint = await browser.evaluate(() => {
    const of = (pressed: string): string[] => {
      const element = document.querySelector<HTMLElement>(
        `[data-testid="reaction"][aria-pressed="${pressed}"]`
      )
      if (!element) return []
      const style = getComputedStyle(element)
      return [
        style.backgroundColor,
        style.backgroundImage,
        style.borderTopColor
      ]
    }
    return { own: of('true'), other: of('false') }
  })
  expect(paint.own.slice(0, 2)).not.toEqual(paint.other.slice(0, 2))
  expect(paint.own[2]).not.toBe(paint.other[2])
  expect(paint.own[0]).toMatch(/^(rgb|color)\(/)
  expect(paint.own[0]).not.toMatch(/rgba|\/\s*0?\.\d/)

  // Bob gives the same 👍: one pill « 👍 2 », still two pills
  await bobReacts(roomId, eventId, '👍')
  await expect(pill('👍')).toHaveText(/^\s*👍\s*2\s*$/, { timeout: 30_000 })
  await expect(pills).toHaveCount(2)

  // A click on her own pill takes hers back: Bob's 👍 stays, alone
  await pill('👍').click()
  await expect(pill('👍')).toHaveText(/^\s*👍\s*$/, { timeout: 30_000 })
  await expect(pill('👍')).toHaveAttribute('aria-pressed', 'false')

  // Her only 😂: a click on its pill removes the pill
  await message.getByTestId('message-hover').hover()
  await message
    .getByTestId('message-hover-reactions')
    .getByRole('button', { name: 'React with 😂' })
    .click()
  await expect(pill('😂')).toHaveCount(1, { timeout: 30_000 })
  await pill('😂').click()
  await expect(pill('😂')).toHaveCount(0, { timeout: 30_000 })
  await expect(pills).toHaveCount(2)

  // Hover on a pill: the names of who gave it
  await pill('😲').hover()
  await expect(screen.getByRole('tooltip')).toContainText('Bob')

  // The « … » menu: « Reactions » opens a row per person with their emojis
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reactions').hover()
  const bob = screen
    .getByTestId('message-reaction-row')
    .filter({ hasText: 'Bob' })
  await expect(bob).toContainText('😲')
  await expect(bob).toContainText('👍')
  // Each row shows the avatar of the person, 24 px before the name, as the
  // rows of « Seen » do (Clément, 2026-11-25); Bob has no picture: initials
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const row = [
          ...document.querySelectorAll('[data-testid="message-reaction-row"]')
        ].find(element => /bob/i.test(element.textContent ?? ''))
        const name = row
          ? [...row.querySelectorAll('*')].find(
              element =>
                element.children.length === 0 &&
                /bob/i.test(element.textContent ?? '')
            )
          : undefined
        if (!row || !name) return false
        const nameLeft = name.getBoundingClientRect().left
        return [...row.querySelectorAll('*')].some(element => {
          const box = element.getBoundingClientRect()
          return (
            Math.round(box.width) === 24 &&
            Math.round(box.height) === 24 &&
            box.right <= nameLeft
          )
        })
      })
    )
    .toBe(true)
  await expectNoAxeViolations(browser)
})

// Clément, 2026-11-23: the time of a bubble always on its own line, under the
// text, even for one word
test('the time of a one-word message stands under its text, for the user and for someone else', async ({
  app,
  browser,
  screen
}) => {
  const name = `Time line ${String(Date.now())}`
  const roomId = await createRoom(name, 'hello')
  await aliceSays(roomId, 'okay')
  await bobSays(roomId, 'sure')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  for (const word of ['okay', 'sure']) {
    const bubble = screen
      .getByTestId('message')
      .filter({ hasText: word })
      .getByTestId('message-bubble')
    await expect(bubble).toBeVisible({ timeout: 30_000 })
    const text = await bubble.getByText(new RegExp(`^${word}$`)).boundingBox()
    const time = await bubble.getByText(/^\d{1,2}:\d{2}/).boundingBox()
    // Under the text: its top at or below the foot of the text
    expect(time?.y ?? 0).toBeGreaterThanOrEqual(
      (text?.y ?? 0) + (text?.height ?? 0) - 1
    )
  }
})

test('the menu of a message starts with Reply, and reacts from its quick row (D183)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hover ${String(Date.now())}`
  await createRoom(name, 'hover me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({ hasText: 'hover me' })

  // Reply: the composer quotes the message
  await message.getByTestId('message-hover').hover({ timeout: 30_000 })
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toContainText('hover me')

  // React: the quick row of the menu
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).first().click()
  await expect(message.getByTestId('reaction')).toContainText('👍', {
    timeout: 30_000
  })
  await expectNoAxeViolations(browser)
})

test('a right click on a message opens its menu: a pill of quick actions, the menu under it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Right click ${String(Date.now())}`
  await createRoom(name, 'right click me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'right click me'
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  // The runner has no right click: the event it would send
  const rightClick = (selector: string): Promise<boolean> =>
    browser.evaluate(target => {
      const element = [...document.querySelectorAll(target)].at(-1)
      if (!element) throw new Error(`no ${target}`)
      return !element.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
    }, selector)
  expect(await rightClick('[data-testid="message-bubble"]')).toBe(true)
  await expect(screen.getByTestId('message-copy-link')).toBeVisible()

  // Two cards, each with its own round corners, a gap between them
  const measure = (): Promise<{ gap: number; radius: string }> =>
    browser.evaluate(() => {
      const box = (id: string): DOMRect => {
        const element = document.querySelector(`[data-testid="${id}"]`)
        if (!element) throw new Error(`no ${id}`)
        return element.getBoundingClientRect()
      }
      const quick = box('message-menu-quick')
      const items = box('message-menu-items')
      return {
        gap: Math.round(items.top - quick.bottom),
        radius: getComputedStyle(
          document.querySelector('[data-testid="message-menu-items"]')!
        ).borderTopLeftRadius
      }
    })
  // Once the menu has grown to its size
  await expect.poll(measure).toEqual({ gap: 4, radius: '16px' })
  await expectNoAxeViolations(browser)
  await browser.keyboard.press('Escape')

  await expect(screen.getByTestId('message-copy-link')).toHaveCount(0)
})

test('a right click away from a selected text opens the menu of the message, one on the selected text keeps the menu of the browser', async ({
  app,
  browser,
  screen
}) => {
  const name = `Right click selection ${String(Date.now())}`
  await createRoom(name, 'right click me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'right click me'
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  // The runner has no right click: « right » is selected as a reader does,
  // then the press and the contextmenu a mouse would send at the middle of
  // `word`. True when the page took the menu from the browser.
  const rightClickOn = (word: string): Promise<boolean> =>
    browser.evaluate(clicked => {
      const bubble = [
        ...document.querySelectorAll('[data-testid="message-bubble"]')
      ].at(-1)
      if (!bubble) throw new Error('no bubble')
      const rangeOf = (text: string): Range => {
        const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = node.textContent?.indexOf(text) ?? -1
          if (start < 0) continue
          const range = document.createRange()
          range.setStart(node, start)
          range.setEnd(node, start + text.length)
          return range
        }
        throw new Error(`no ${text}`)
      }
      const selection = getSelection()
      selection?.removeAllRanges()
      selection?.addRange(rangeOf('right'))
      if (selection?.toString() !== 'right') throw new Error('not selected')
      const box = rangeOf(clicked).getBoundingClientRect()
      const point = {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2
      }
      const target = document.elementFromPoint(point.clientX, point.clientY)
      if (!target || !bubble.contains(target)) throw new Error('off the bubble')
      const init = { bubbles: true, cancelable: true, button: 2, ...point }
      target.dispatchEvent(new MouseEvent('mousedown', { ...init, buttons: 2 }))
      return !target.dispatchEvent(new MouseEvent('contextmenu', init))
    }, word)

  // On « me », two words away from the selected « right »
  expect(await rightClickOn('me')).toBe(true)
  await expect(screen.getByTestId('message-copy-link')).toBeVisible()
  await expectNoAxeViolations(browser)
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('message-copy-link')).toHaveCount(0)

  // On the selected « right »: Copy of the browser
  expect(await rightClickOn('right')).toBe(false)
  await expect(screen.getByTestId('message-copy-link')).toHaveCount(0)
})

test('the emoji picker opens on the emojis used lately, and a quick reaction is never offered twice', async ({
  app,
  browser,
  screen
}) => {
  const name = `Recent ${String(Date.now())}`
  await createRoom(name, 'react to me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'react to me' })

  // 👍 from the picker, as the catalog spells it
  await message.getByTestId('message-hover').hover({ timeout: 30_000 })
  await message.getByTestId('message-more').click()
  await screen.getByTestId('more-reactions').click()
  await screen.getByRole('button', { name: /👍/ }).first().click()
  await expect(message.getByTestId('reaction')).toContainText('👍', {
    timeout: 30_000
  })

  // The composer picker starts with it
  await screen.getByRole('button', { name: 'Insert an emoji' }).click()
  await expect(screen.getByTestId('emoji-picker')).toContainText('Recent')
  await expect(
    screen.getByTestId('emoji-picker').getByRole('button').first()
  ).toHaveAccessibleName(/👍/)
  // No name line under the grid (Clément, 2026-10-20)
  await expect(screen.getByTestId('emoji-name')).toHaveCount(0)
  // Hiding the emojis the device cannot draw never empties the grid
  await expect(
    screen.getByTestId('emoji-picker').getByRole('button', { name: /😀/ })
  ).toHaveCount(1)
  await browser.keyboard.press('Escape')

  // The quick reactions hold one 👍, whichever way it is spelled
  await message.getByTestId('message-hover').hover()
  await message.getByRole('button', { name: 'Message actions' }).click()
  await expect(
    screen
      .getByTestId('message-menu-quick')
      .getByRole('button', { name: /^React with 👍/ })
  ).toHaveCount(1)
  await browser.keyboard.press('Escape')
})

test('a /me is drawn as an action, in the timeline and in the room list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Action ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const composer = screen.getByTestId('composer-input')
  await composer.fill(`/me waves ${stamp}`)
  await composer.press('Enter')

  await expect(
    screen.getByTestId('message').filter({ hasText: `* alice waves ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  // The row reads Markdown, which takes the star: the action alone, no « You: »
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toContainText(`alice waves ${stamp}`)
  await expect(row).not.toContainText('You:')
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ msgtype: 'm.emote', body: `waves ${stamp}` })
})

test('the pinned banner shows a formatted message as plain text, and its pane shows it too', async ({
  app,
  browser,
  screen
}) => {
  const name = `PinMd ${String(Date.now())}`
  const roomId = await createRoom(name, '_alpha_ beta **gamma**')
  await aliceSays(roomId, 'another one')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const pinIt = async (text: string): Promise<void> => {
    const message = screen.getByTestId('message').filter({ hasText: text })
    await expect(message).toBeVisible({ timeout: 30_000 })
    await message.getByTestId('message-hover').hover()
    await message.getByTestId('message-more').click()
    await screen.getByTestId('message-pin').click()
    await expect(message.getByTestId('message-pin-mark')).toBeVisible()
  }
  await pinIt('another one')
  // The last pinned shows first
  await pinIt('gamma')
  const banner = screen.getByTestId('pinned-banner')
  await expect(banner).toContainText('alpha beta gamma')
  // The banner opens the pane of the pins (Clément, 2026-11-29)
  await banner.click()
  await expect(
    screen.getByTestId('pinned-view-item').filter({ hasText: 'gamma' })
  ).toContainText('alpha beta gamma', { timeout: 30_000 })
})

test('one emoji alone is drawn big, several emoji or a text are not (D226, D499)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Jumbo ${String(Date.now())}`
  const roomId = await createRoom(name, 'plain words')
  await aliceSays(roomId, '😀')
  await aliceSays(roomId, '😈😈😈')
  await aliceSays(roomId, 'hi 😀')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const size = (text: string): Promise<number> =>
    browser.evaluate(text => {
      const row = [
        ...document.querySelectorAll('[data-testid="message"]')
      ].find(element => element.textContent?.startsWith(text))
      const bubble = row?.querySelector('[data-testid="message-bubble"]')
      const body = [...(bubble?.querySelectorAll('*') ?? [])]
        .reverse()
        .find(element => element.textContent?.startsWith(text))
      return body ? parseFloat(getComputedStyle(body).fontSize) : 0
    }, text)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'hi 😀' })
  ).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => size('😀')).toBe(48)
  expect(await size('😈😈😈')).toBeLessThan(20)
  expect(await size('hi 😀')).toBeLessThan(20)
  expect(await size('plain words')).toBeLessThan(20)
})

test('the « … » menu of a message with a file offers Download, a text message does not', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Menu download ${stamp}`
  await createRoom(name, `just words ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const words = screen.getByTestId('message').filter({ hasText: 'just words' })
  await words.getByTestId('message-hover').hover()
  await words.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-forward')).toBeVisible()
  await expect(screen.getByTestId('message-download')).toHaveCount(0)
  await browser.keyboard.press('Escape')

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
  const photo = screen.getByTestId('message').last()
  await photo.getByTestId('message-hover').hover()
  await photo.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-download')).toBeVisible()
})

test('the hover of a message shows the quick reactions above its top right, hidden while the « … » menu is open', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hover reactions ${String(Date.now())}`
  await createRoom(name, 'react to me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'react to me'
  })
  await expect(message).toBeVisible({ timeout: 30_000 })

  await message.getByTestId('message-hover').hover()
  const bar = message.getByTestId('message-hover-reactions')
  await expect(bar).toBeVisible()
  // Above the bubble: a one-line message stays readable
  const barBox = await bar.boundingBox()
  const bubbleBox = await message.getByTestId('message-bubble').boundingBox()
  expect((barBox?.y ?? 999) + (barBox?.height ?? 0)).toBeLessThanOrEqual(
    bubbleBox?.y ?? 0
  )
  // The menu holds the same row: the one of the hover goes away
  await message.getByTestId('message-more').click()
  await expect(bar).toHaveCount(0)
  await browser.keyboard.press('Escape')

  await message.getByTestId('message-hover').hover()
  await bar.getByRole('button', { name: 'React with 👍' }).click()
  await expect(message.getByTestId('reaction')).toContainText('👍')
})

test('the emoji picker opens inside the screen while its chunk loads (D561)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Picker place ${String(Date.now())}`
  await createRoom(name, 'pick an emoji')
  // No prefetch on idle: the chunk of the picker comes with its first opening
  await browser.addInitScript('window.requestIdleCallback = () => 0')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route('**/static/js/async/**', async route => {
    await held
    await route.continue()
  })

  // The popover opens, and places itself, before the picker exists
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('emoji-picker')).toHaveCount(0)
  release()
  await expect(screen.getByTestId('emoji-picker')).toBeVisible()

  // offset*: the popover grows in by a transform, which they do not count
  const isInside = await browser.evaluate(() => {
    const paper = document.querySelector(
      '[data-testid="emoji-picker"]'
    )?.parentElement
    if (!paper) throw new Error('no picker')
    return (
      paper.offsetTop >= 0 &&
      paper.offsetLeft >= 0 &&
      paper.offsetTop + paper.offsetHeight <= window.innerHeight &&
      paper.offsetLeft + paper.offsetWidth <= window.innerWidth
    )
  })
  expect(isInside).toBe(true)
  await browser.keyboard.press('Escape')
})

test('a panel that does not load says so, the app stays, and Retry brings it back (D567)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Panel failed ${String(Date.now())}`
  await createRoom(name, 'the app stays')
  // No prefetch on idle: the chunk of the picker comes with its first opening,
  // gone as in a tab older than the deployment
  await browser.addInitScript('window.requestIdleCallback = () => 0')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  let isGone = true
  await browser.route('**/static/js/async/**', route =>
    isGone ? route.abort() : route.continue()
  )

  // In the place of the picker, inside its popover
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('panel-load-failed')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('panel-load-failed')).toHaveCount(0)
  await expect(screen.getByTestId('message').first()).toBeVisible()

  // A failed chunk stays failed until the page loads again
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('panel-load-failed')).toBeVisible()
  isGone = false
  await screen.getByTestId('panel-load-retry').click()
  await expect(screen.getByTestId('panel-load-failed')).toHaveCount(0)
  await screen.getByTestId('composer-emoji').click({ timeout: 30_000 })
  await expect(screen.getByTestId('emoji-picker')).toBeVisible()
  await browser.keyboard.press('Escape')
})

// Clément, 2026-11-25: on hover, the initials of the avatar of an author got
// underlined. The round avatar is the target as a whole: nothing of it is
// underlined. The name keeps its own hover for now (a new design is coming):
// this test says nothing of it.
test('the avatar of an author under the pointer underlines nothing', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Avatar hover ${stamp}`
  await createRoom(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Hello ${stamp}` })
  await expect(message).toBeVisible({ timeout: 30_000 })

  // The avatar comes first in the row, before the name
  await message.getByTestId('message-author').first().hover()

  const underlined = await browser.evaluate(text => {
    const row = [...document.querySelectorAll('[data-testid="message"]')].find(
      each => each.textContent?.includes(text)
    )
    const avatar = row?.querySelector(
      '[data-testid="message-author"][aria-hidden="true"]'
    )
    if (!avatar) return null
    // The avatar is the one under the pointer
    if (!avatar.matches(':hover')) return null
    return [avatar, ...avatar.querySelectorAll('*')].some(element =>
      getComputedStyle(element).textDecorationLine.includes('underline')
    )
  }, `Hello ${stamp}`)
  expect(underlined).toBe(false)
})

test('the pinned pane shows each pin as a card: a daily plan keeps its form, folds to 3 lines, and unpins from there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Pinned cards ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const tasks = Array.from(
    { length: 8 },
    (_, i) => `[ ] Task ${String(i + 1)} ${stamp}`
  )
  const planId = await aliceSaysFormatted(
    roomId,
    [`### Plan ${stamp}`, ...tasks.map(task => `- ${task}`)].join('\n'),
    `<h3>Plan ${stamp}</h3><ul>${tasks.map(task => `<li>${task}</li>`).join('')}</ul>`
  )
  const shortId = await aliceSays(roomId, `short ${stamp}`)
  // The last pinned last: the banner, and the pane, show it first
  await alicePins(roomId, [planId, shortId])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The banner opens the side pane directly (Clément, 2026-11-29)
  await screen.getByTestId('pinned-banner').click()
  await expect(screen.getByRole('menu')).toHaveCount(0)
  const items = screen.getByTestId('pinned-view-item')
  await expect(items).toHaveCount(2, { timeout: 30_000 })
  const title = screen
    .getByTestId('pane-header')
    .getByRole('heading', { level: 1 })
  await expect(title).toHaveText('Pinned · 2')
  const plan = items.filter({ hasText: `Plan ${stamp}` })
  const short = items.filter({ hasText: `short ${stamp}` })
  await expect(short.getByText('1', { exact: true })).toBeVisible()
  await expect(plan.getByText('2', { exact: true })).toBeVisible()

  // Drawn as its bubble: a heading and a list, not markdown line by line
  await expect(
    plan.getByRole('heading', { name: `Plan ${stamp}` })
  ).toBeVisible()
  await expect(plan.getByText('###')).toHaveCount(0)
  // Drawn with the styles of the bubble: the heading at its size, the list
  // with its bullets and indent, not those of a list nested in the list of
  // cards (ui-auditor, 2026-11-28)
  const styles = await browser.evaluate(text => {
    const holding = (selector: string) =>
      [...document.querySelectorAll(selector)].find(each =>
        each.textContent?.includes(text)
      )
    const bubble = holding('[data-testid="message"]')
    const card = holding('[data-testid="pinned-view-item"]')
    const of = (root: Element | undefined) => {
      const heading = root?.querySelector('h3')
      const list = root?.querySelector('ul')
      const item = root?.querySelector('li')
      return {
        headingSize: heading ? getComputedStyle(heading).fontSize : null,
        bullet: list ? getComputedStyle(list).listStyleType : null,
        indent: list ? getComputedStyle(list).paddingLeft : null,
        // The body text, not a bold title of the card
        weight: item ? getComputedStyle(item).fontWeight : null
      }
    }
    return { bubble: of(bubble), card: of(card) }
  }, `Plan ${stamp}`)
  expect(styles.bubble.headingSize).not.toBeNull()
  expect(styles.card).toEqual(styles.bubble)
  expect(styles.card.bullet).toBe('disc')
  expect(styles.card.weight).toBe('400')
  // Clamped to 3 lines; « Read all » opens it in place, « Show less » folds it
  // (a clipped line still counts as visible: the card's height tells)
  const planHeight = (): Promise<number> =>
    browser.evaluate(text => {
      const card = [
        ...document.querySelectorAll('[data-testid="pinned-view-item"]')
      ].find(each => each.textContent?.includes(text))
      return card?.getBoundingClientRect().height ?? 0
    }, `Plan ${stamp}`)
  const folded = await planHeight()
  const planMessage = screen
    .getByTestId('message')
    .filter({ hasText: `Plan ${stamp}` })
  await plan.getByRole('button', { name: 'Read all' }).click()
  await expect(plan.getByRole('button', { name: 'Show less' })).toBeVisible()
  // « Read all » keeps its own action: it does not go to the message
  await expect(planMessage).not.toHaveAttribute('data-highlighted', 'true')
  // Ten lines take more than twice the room of three
  expect(await planHeight()).toBeGreaterThan(folded * 1.5)
  await expect(items).toHaveCount(2)
  await plan.getByRole('button', { name: 'Show less' }).click()
  await expect(plan.getByRole('button', { name: 'Read all' })).toBeVisible()
  expect(await planHeight()).toBe(folded)
  // A short message has nothing more to read
  await expect(short.getByRole('button', { name: 'Read all' })).toHaveCount(0)

  // Unpin from the pane: that card goes, the count follows, the other stays;
  // the Unpin icon does not go to the message (Clément, 2026-11-29)
  const shortMessage = screen
    .getByTestId('message')
    .filter({ hasText: `short ${stamp}` })
  await short.getByRole('button', { name: 'Unpin' }).click()
  await expect(items).toHaveCount(1, { timeout: 30_000 })
  await expect(title).toHaveText('Pinned · 1')
  await expect(items).toContainText(`Plan ${stamp}`)
  await expect(shortMessage).not.toHaveAttribute('data-highlighted', 'true')

  // The whole card goes to its message, as « Go to message » does
  await plan.getByRole('heading', { name: `Plan ${stamp}` }).click()
  await expect(planMessage).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
})

// Clément, 2026-11-29: the quick menu is gone; at 320 px the list icon
// stays inside the screen and the banner opens the pane of the pins
test('at 320 px, the list icon of the pins stays inside the screen and the banner opens their pane', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Narrow pins ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const firstId = await aliceSays(roomId, `first ${stamp}`)
  const secondId = await aliceSays(roomId, `second ${stamp}`)
  await alicePins(roomId, [firstId, secondId])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.setViewport({ width: 320, height: 640 })

  const list = screen.getByRole('button', { name: 'All pinned messages' })
  await expect(list).toBeVisible({ timeout: 30_000 })
  const box = await list.boundingBox()
  const width = await browser.evaluate(() => window.innerWidth)
  expect(box).not.toBeNull()
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.x ?? Infinity) + (box?.width ?? 0)).toBeLessThanOrEqual(width)

  await screen.getByTestId('pinned-banner').click()
  await expect(screen.getByRole('menu')).toHaveCount(0)
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(2, {
    timeout: 30_000
  })
  await browser.setViewport({ width: 1280, height: 720 })
})

test('nested lists in a bubble keep the bullets of the browser: square at the third level, circle under a numbered list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Nested lists ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  await aliceSaysFormatted(
    roomId,
    `- one ${stamp}\n  - two\n    - three\n1. first\n   - under`,
    `<ul><li>one ${stamp}<ul><li>two<ul><li>three</li></ul></li></ul></li></ul>` +
      '<ol><li>first<ul><li>under</li></ul></li></ol>'
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('message').filter({ hasText: `one ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })

  // The defaults main relied on before the bubble styled its lists
  const bullets = await browser.evaluate(text => {
    const bubble = [
      ...document.querySelectorAll('[data-testid="message"]')
    ].find(each => each.textContent?.includes(text))
    const type = (selector: string) => {
      const list = bubble?.querySelector(selector)
      return list ? getComputedStyle(list).listStyleType : null
    }
    return { third: type('ul ul ul'), underNumbered: type('ol ul') }
  }, `one ${stamp}`)
  expect(bullets).toEqual({ third: 'square', underNumbered: 'circle' })
})
