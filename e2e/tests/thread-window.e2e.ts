import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a thread opens in a window that folds down and closes', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window ${stamp}`
  const reply = `Window reply ${stamp}`
  await createRoom(room, `Window root ${stamp}`, [reply])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toHaveAttribute('data-testid', 'thread-panel')
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
  await expect(screen.getByTestId('composer').first()).toBeVisible()

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect(threadWindow.getByTestId('timeline')).toBeHidden()
  await threadWindow.getByRole('button', { name: 'Restore the thread' }).click()
  await expect(threadWindow.getByText(reply)).toBeVisible()

  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: `Window root ${stamp}` })
      .first()
  ).toBeFocused()
})

test('the thread window stays open while the user moves to another room', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window stays ${stamp}`
  const other = `Window elsewhere ${stamp}`
  const answer = `Answer from elsewhere ${stamp}`
  await createRoom(room, `Window stays root ${stamp}`, [`First ${stamp}`])
  await createRoom(other, `Elsewhere root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(`First ${stamp}`, {
    timeout: 30_000
  })

  await openRoom({ screen }, other)
  await expect(threadWindow).toContainText(`First ${stamp}`)
  await threadWindow.getByTestId('composer-input').fill(answer)
  await threadWindow.getByTestId('composer-send').click()
  await expect(threadWindow).toContainText(answer, { timeout: 30_000 })
  await expect(screen.getByTestId('timeline').first()).not.toContainText(answer)

  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(threadWindow).toHaveCount(0)
})

test('an expanded thread takes the middle column, then goes back to its window', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window expand ${stamp}`
  const other = `Window expand elsewhere ${stamp}`
  const reply = `Expand reply ${stamp}`
  const answer = `Expand answer ${stamp}`
  await createRoom(room, `Window expand root ${stamp}`, [reply])
  await createRoom(other, `Expand elsewhere root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })

  await threadWindow.getByRole('button', { name: 'Expand the thread' }).click()
  await expect(threadWindow).toHaveCount(0)
  const main = screen.getByRole('main')
  await expect(main).toContainText(reply)
  await expect(main.getByTestId('composer')).toHaveCount(1)
  await expect(
    main.getByRole('button', { name: 'Minimize the thread' })
  ).toHaveCount(0)
  await main.getByTestId('composer-input').fill(answer)
  await main.getByTestId('composer-send').click()
  await expect(main).toContainText(answer, { timeout: 30_000 })

  await main.getByRole('button', { name: 'Shrink the thread' }).click()
  await expect(threadWindow).toContainText(answer)
  await expect(screen.getByTestId('composer')).toHaveCount(2)

  await threadWindow.getByRole('button', { name: 'Expand the thread' }).click()
  await expect(threadWindow).toHaveCount(0)
  await openRoom({ screen }, other)
  await expect(threadWindow).toContainText(answer)
  await expect(screen.getByTestId('timeline').first()).not.toContainText(answer)
})

test('a thread window of another room expands into the middle column of its room (#1809)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window expand away ${stamp}`
  const other = `Window expand away elsewhere ${stamp}`
  const reply = `Expand away reply ${stamp}`
  await createRoom(room, `Window expand away root ${stamp}`, [reply])
  await createRoom(other, `Expand away elsewhere root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
  await openRoom({ screen }, other)

  await threadWindow.getByRole('button', { name: 'Expand the thread' }).click()
  await expect(threadWindow).toHaveCount(0)
  const main = screen.getByRole('main')
  await expect(main).toContainText(reply)
  await expect(
    main.getByRole('button', { name: 'Shrink the thread' })
  ).toBeVisible()

  await main.getByRole('button', { name: 'Shrink the thread' }).click()
  await expect(threadWindow).toContainText(reply)
  await expect(screen.getByTestId('timeline').first()).toContainText(
    `Window expand away root ${stamp}`,
    { timeout: 30_000 }
  )
})

test('several thread windows stay open side by side, each folding on its own', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `Windows one ${stamp}`
  const second = `Windows two ${stamp}`
  await createRoom(first, `Windows one root ${stamp}`, [`One ${stamp}`])
  await createRoom(second, `Windows two root ${stamp}`, [`Two ${stamp}`])
  await signIn({ app, browser, screen })

  for (const [room, root] of [
    [first, `Windows one root ${stamp}`],
    [second, `Windows two root ${stamp}`]
  ] as const) {
    await openRoom({ screen }, room)
    await screen
      .getByTestId('message')
      .filter({ hasText: root })
      .getByTestId('thread-card')
      .click({ timeout: 30_000 })
    await expect(
      screen.getByTestId('thread-panel').filter({ hasText: root })
    ).toBeVisible({ timeout: 30_000 })
  }
  const windows = screen.getByTestId('thread-panel')
  await expect(windows).toHaveCount(2)
  const one = windows.filter({ hasText: `Windows one root ${stamp}` })
  const two = windows.filter({ hasText: `Windows two root ${stamp}` })
  await expect(one).toBeVisible({ timeout: 30_000 })
  await expect(two).toBeVisible({ timeout: 30_000 })

  await one.getByRole('button', { name: 'Minimize the thread' }).click()
  await expect(one).toHaveAttribute('data-minimized', 'true')
  await expect(two).toHaveAttribute('data-minimized', 'false')
  await expect(two.getByText(`Two ${stamp}`)).toBeVisible()

  await two.getByRole('button', { name: 'Close' }).click()
  await expect(windows).toHaveCount(1)
  await expect(one).toHaveAttribute('data-minimized', 'true')
})

test('a video of a thread window opens in the viewer over the whole page, and comes back to the thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window video ${stamp}`
  const reply = `Window video reply ${stamp}`
  await createRoom(room, `Window video root ${stamp}`, [reply])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })

  await threadWindow
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/clip.mp4', import.meta.url).pathname)
  await threadWindow.getByTestId('composer-send').click()
  await threadWindow.getByTestId('video-play').click({ timeout: 30_000 })

  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  const frame = await threadWindow.boundingBox()
  const viewport = await browser.evaluate(() => window.innerWidth)
  const shown = await viewer.boundingBox()
  expect(shown!.width).toBeGreaterThan(frame!.width)
  expect(shown!.width).toBe(viewport)
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLVideoElement>(
              '[data-testid="image-viewer"] video'
            )?.videoWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)

  await viewer.getByLabel('Close').click()
  await expect(viewer).toBeHidden()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow.getByText(reply)).toBeVisible()
})

test('the thread window, open or folded, leaves the send button of the room free', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window send ${stamp}`
  await createRoom(room, `Window send root ${stamp}`, [`Reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  const composer = screen.getByTestId('composer').first()
  await composer.getByRole('textbox').fill('hello')
  const send = composer.getByTestId('composer-send')
  await expect(send).toBeVisible()
  const isUncovered = async (): Promise<boolean> => {
    const box = (await send.boundingBox())!
    return browser.evaluate(
      ([x, y]) =>
        document
          .elementFromPoint(x!, y!)
          ?.closest('[data-testid="composer-send"]') !== null,
      [box.x + box.width / 2, box.y + box.height / 2]
    )
  }

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toBeVisible()
  expect(await isUncovered()).toBe(true)

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  expect(await isUncovered()).toBe(true)

  await composer.getByRole('textbox').fill('a\nb\nc\nd\ne\nf')
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect.poll(isUncovered).toBe(true)
  await threadWindow.getByRole('button', { name: 'Restore the thread' }).click()
  await expect.poll(isUncovered).toBe(true)
})

test('on a phone, the folded thread tab leaves the composer and its send button free', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window phone ${stamp}`
  await browser.setViewport({ width: 360, height: 732 })
  await createRoom(room, `Window phone root ${stamp}`, [`Reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')

  const composer = screen.getByTestId('composer').first()
  await expect(composer).toBeVisible()
  const tab = (await threadWindow.boundingBox())!
  const field = (await composer.boundingBox())!
  expect(tab.y + tab.height).toBeLessThanOrEqual(field.y + 1)
})

test('a thread window is titled by its root message, « Thread » small under it, and a press on a card opens it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window title ${stamp}`
  const root = `Title root ${stamp}`
  await createRoom(room, root, [`Title reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .getByText(/comment/)
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow.getByRole('heading', { name: root })).toBeVisible()
  await expect(threadWindow.getByTestId('pane-subtitle')).toHaveText('Thread')

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await threadWindow.getByRole('heading', { name: root }).click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
})

test('a folded thread window opens from the empty part of its bar, and Close does not open it (D741)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window bar ${stamp}`
  await createRoom(room, `Bar root ${stamp}`, [`Bar reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toContainText(`Bar reply ${stamp}`, {
    timeout: 30_000
  })

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')

  const blank = await browser.evaluate(() => {
    const header = document.querySelector<HTMLElement>(
      '[data-testid="thread-panel"] [data-testid="pane-header"]'
    )
    const title = header?.querySelector<HTMLElement>(
      '[data-testid="pane-title-button"]'
    )
    if (!header || !title) throw new Error('no folded header with a title')
    const textEnd = title.getBoundingClientRect().right
    const actionsStart = Math.min(
      ...[...header.querySelectorAll('button')]
        .filter(button => button !== title)
        .map(button => button.getBoundingClientRect().left)
        .filter(left => left > textEnd)
    )
    if (!Number.isFinite(actionsStart))
      throw new Error('no button right of the title')
    const box = header.getBoundingClientRect()
    return { x: (textEnd + actionsStart) / 2, y: box.top + box.height / 2 }
  })
  await browser.mouse.click(blank.x, blank.y)
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow.getByText(`Bar reply ${stamp}`)).toBeVisible()

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
})

test('the thread window names its room and goes back to the original message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window origin ${stamp}`
  const other = `Window origin elsewhere ${stamp}`
  await createRoom(room, `Window origin root ${stamp}`, [`Reply ${stamp}`])
  await createRoom(other, `Origin elsewhere root ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(`Reply ${stamp}`, {
    timeout: 30_000
  })

  await openRoom({ screen }, other)
  const link = threadWindow.getByTestId('thread-room-link')
  await expect(link).toContainText(room)
  await link.click()
  await expect(screen.getByTestId('timeline').first()).toContainText(
    `Window origin root ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(threadWindow).toContainText(`Reply ${stamp}`)

  await openRoom({ screen }, other)
  await threadWindow.getByTestId('thread-menu').click()
  await screen.getByTestId('thread-go-to-message').click()
  await expect(screen.getByTestId('timeline').first()).toContainText(
    `Window origin root ${stamp}`,
    { timeout: 30_000 }
  )

  const quoted = `Quoted answer ${stamp}`
  await openRoom({ screen }, other)
  await threadWindow.getByTestId('composer-input').fill(quoted)
  await threadWindow.getByTestId('composer-send').click()
  await expect(threadWindow).toContainText(quoted, { timeout: 30_000 })
  await threadWindow.getByText(quoted).hover()
  await threadWindow.getByRole('button', { name: 'Reply' }).first().click()
  await threadWindow.getByTestId('composer-input').fill(`Follow ${stamp}`)
  await threadWindow.getByTestId('composer-send').click()
  await threadWindow
    .getByTestId('message-quote')
    .first()
    .click({ timeout: 30_000 })
  await expect(screen.getByTestId('timeline').first()).toContainText(
    `Window origin root ${stamp}`,
    { timeout: 30_000 }
  )

  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(threadWindow).toHaveCount(0)
})
