import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, showRoomInfo, signIn } from './flows'
import { expectSaneLayout, overflowsWidth, spaceText } from './layout'
import { bobSays, createDirectRoom, createRoom } from './rooms'

for (const width of [320, 640]) {
  test(`a phone of ${String(width)} px shows one pane at a time, without horizontal scroll`, async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    await browser.setViewport({ width, height: 700 })
    await createRoom(`Narrow ${stamp}`, 'Fits on a phone')
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)

    await openRoom({ screen }, `Narrow ${stamp}`)
    await expect(screen.getByTestId('timeline')).toContainText(
      'Fits on a phone'
    )
    await expect(screen.getByTestId('room-list')).toBeHidden()
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)

    await screen.getByTestId('pane-title-button').click()
    await expect(screen.getByTestId('info-panel')).toBeVisible()
    await expect(screen.getByTestId('timeline')).toBeHidden()
    expect(await overflowsWidth(browser)).toBe(false)
    await expectNoAxeViolations(browser)
    await screen
      .getByTestId('info-panel')
      .getByRole('button', { name: 'Hide room info' })
      .click()
    await expect(screen.getByTestId('timeline')).toBeVisible()
    await screen.getByTestId('back-to-list').click()
    await expect(screen.getByTestId('room-list')).toBeVisible()
  })
}

async function expectSaneScreens(
  fixtures: Fixtures,
  name: string,
  message: string
): Promise<void> {
  const { browser, screen } = fixtures
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expectSaneLayout(browser)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(message)
  await expectSaneLayout(browser)
  await screen.getByTestId('pane-title-button').click()
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  await expectSaneLayout(browser)
}

for (const width of [320, 390, 768, 769, 1280]) {
  test(`at ${String(width)} px nothing overflows, overlaps, is cut off or out of reach`, async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    await browser.setViewport({ width, height: 800 })
    await createRoom(`Layout ${stamp}`, `Laid out ${stamp}`)
    await signIn({ app, browser, screen })
    await expectSaneScreens(
      { app, browser, screen },
      `Layout ${stamp}`,
      `Laid out ${stamp}`
    )
  })
}

test('with the text spacing of WCAG 1.4.12 nothing is cut off or overlaps, at 1280 and 320 px', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await browser.setViewport({ width: 1280, height: 800 })
  await createRoom(`Spaced ${stamp}`, `Spaced out ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await spaceText(browser)
  expect(
    await browser.evaluate(() => getComputedStyle(document.body).letterSpacing)
  ).not.toBe('normal')
  await expectSaneScreens(
    { app, browser, screen },
    `Spaced ${stamp}`,
    `Spaced out ${stamp}`
  )
  await screen
    .getByTestId('info-panel')
    .getByRole('button', { name: 'Hide room info' })
    .click()

  await browser.setViewport({ width: 320, height: 700 })
  await expect(screen.getByTestId('timeline')).toContainText(
    `Spaced out ${stamp}`
  )
  await expectSaneLayout(browser)
  await screen.getByTestId('pane-title-button').click()
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  await expectSaneLayout(browser)
  await screen
    .getByTestId('info-panel')
    .getByRole('button', { name: 'Hide room info' })
    .click()
  await screen.getByTestId('back-to-list').click()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expectSaneLayout(browser)
})

test('the tooltip of a message menu closed with Escape does not stay over the composer once narrowed', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await browser.setViewport({ width: 1440, height: 900 })
  await createRoom(`Tooltip ${stamp}`, `Hover me ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Tooltip ${stamp}`)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Hover me ${stamp}` })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await browser.keyboard.press('Escape')
  await browser.setViewport({ width: 390, height: 844 })

  await expect(
    screen.getByRole('tooltip').filter({ hasText: 'Message actions' })
  ).toBeHidden()
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-poll')).toBeVisible()
  await browser.keyboard.press('Escape')
  await browser.setViewport({ width: 1280, height: 720 })
})

test('a conversation at its bottom stays there when the window widens (#892)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await browser.setViewport({ width: 390, height: 844 })
  const roomId = await createRoom(`Widen ${stamp}`, `first ${stamp}`)
  for (let index = 0; index < 25; index += 1) {
    await bobSays(
      roomId,
      `message ${String(index)} ${stamp} that runs over two lines on a phone`
    )
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Widen ${stamp}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: `message 24 ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })

  await browser.setViewport({ width: 1280, height: 720 })

  await expect
    .poll(() =>
      browser.evaluate(() => {
        const timeline = document.querySelector('[data-testid="timeline"]')
        return timeline
          ? timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight
          : Infinity
      })
    )
    .toBeLessThan(16)
  await expect(screen.getByTestId('jump-to-latest')).toHaveCount(0)
})

test('on a phone the name keeps the header: search is in the « … » (#892, D473)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await browser.setViewport({ width: 390, height: 844 })
  const name = `perf test (Claude) ${stamp}`
  await createRoom(name, `hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('header-more')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('header-search')).toHaveCount(0)
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-search').click()
  await expect(screen.getByTestId('room-search')).toBeFocused({
    timeout: 30_000
  })

  await browser.setViewport({ width: 1280, height: 720 })
  await expect(screen.getByTestId('header-search')).toBeVisible()
})

test('in French at 320 px, the label of each tile of a person stays inside its tile, spaced out too', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await createDirectRoom(`Narrow tiles ${String(Date.now())}`)
  await browser.setViewport({ width: 320, height: 700 })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ language: 'fr' })
    )
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await showRoomInfo({ screen })
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('profile-search')).toHaveText('Rechercher', {
    timeout: 30_000
  })

  const outOfTiles = (): Promise<string[]> =>
    browser.evaluate(() =>
      [
        'profile-message',
        'profile-video',
        'profile-search',
        'profile-more'
      ].flatMap(id => {
        const tile = document.querySelector(
          `[data-testid="info-panel"] [data-testid="${id}"]`
        )
        const text = tile?.textContent.trim() ?? ''
        const label = tile
          ? Array.from(tile.querySelectorAll('*')).find(
              each =>
                each.children.length === 0 && each.textContent.trim() === text
            )
          : undefined
        if (!tile) return []
        if (!label) return [`${id}: no label found`]
        const outer = tile.getBoundingClientRect()
        const inner = label.getBoundingClientRect()
        const isOut =
          inner.left < outer.left - 0.5 ||
          inner.right > outer.right + 0.5 ||
          label.scrollWidth > label.clientWidth + 1
        return isOut
          ? [
              `${id}: label ${String(Math.round(inner.width))} px in a ${String(Math.round(outer.width))} px tile`
            ]
          : []
      })
    )
  expect(await outOfTiles()).toEqual([])
  await spaceText(browser)
  expect(await outOfTiles()).toEqual([])

  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.display')
  })
})
