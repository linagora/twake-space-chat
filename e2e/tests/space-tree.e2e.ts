import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceInvitesBob,
  aliceSays,
  bobOpensCallThread,
  bobSays,
  bobSpaceAliceJoined,
  bobSpaceWithSubspaces,
  createSpaceWithChannel
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the channels of a space show under it, fold, and a subspace is added from there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Tree ${stamp}`
  const channel = `Leaf ${stamp}`
  const subspace = `Branch ${stamp}`
  await createSpaceWithChannel(space, channel)
  await signIn({ app, browser, screen })
  const list = screen.getByTestId('room-list')
  const spaceRow = screen.getByTestId('room-row').filter({ hasText: space })
  const channelRow = screen.getByTestId('room-row').filter({ hasText: channel })
  await expect(channelRow).toBeVisible({ timeout: 30_000 })
  await expect(channelRow.getByTestId('room-kind-badge')).toHaveAttribute(
    'data-kind',
    'channel'
  )
  const small = await channelRow.getByTestId('room-kind-badge').boundingBox()
  expect(small?.width).toBe(14)
  await expect(spaceRow.getByTestId('room-kind-badge')).toHaveAttribute(
    'data-kind',
    'space'
  )
  const badge = await spaceRow.getByTestId('room-kind-badge').boundingBox()
  expect(badge?.width).toBe(20)
  const { iconWidth, nameColour, timeColour } = await browser.evaluate(() => {
    const row = document
      .querySelector('[data-kind="space"]')
      ?.closest('[data-testid="room-row"]')
    const colour = (selector: string): string | undefined => {
      const el = row?.querySelector(selector)
      return el ? getComputedStyle(el).color : undefined
    }
    return {
      iconWidth: row
        ?.querySelector('[data-testid="room-kind-badge"] svg')
        ?.getBoundingClientRect().width,
      nameColour: colour('[data-testid="room-name"]'),
      timeColour: colour('[data-testid="room-time"]')
    }
  })
  expect(iconWidth).toBe(14)
  expect(nameColour).not.toBe(timeColour)

  await expect
    .poll(async () => {
      const text = (await list.textContent()) ?? ''
      const at = text.indexOf(channel)
      return (
        at > text.indexOf(space) &&
        (text.indexOf('Groups') === -1 || at < text.indexOf('Groups'))
      )
    })
    .toBe(true)

  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(channelRow).toHaveCount(0)
  await expect(spaceRow).toBeVisible()
  await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .click()
  await expect(channelRow).toBeVisible()
  expect(
    await browser.evaluate(
      (name: string) =>
        [
          ...document.querySelectorAll<HTMLElement>(
            '[data-testid="room-list"] li.MuiCollapse-root'
          )
        ].find(item => item.textContent.includes(name))?.style
          .transitionDuration,
      channel
    )
  ).toBe('200ms')

  await screen.getByRole('button', { name: `Create in space ${space}` }).click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
  ).toBeVisible()
  await screen.getByTestId('create-space').click()
  await screen.getByTestId('create-name').fill(subspace)
  await browser.evaluate((name: string) => {
    const observer = new MutationObserver(() => {
      const text =
        document.querySelector('[data-testid="room-list"]')?.textContent ?? ''
      if (!text.includes(name)) return
      document.body.dataset.firstList = text
      observer.disconnect()
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    })
  }, subspace)
  await screen.getByTestId('create-submit').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: subspace })
  ).toBeVisible({ timeout: 30_000 })
  const text = await browser.evaluate(
    () => document.body.dataset.firstList ?? ''
  )
  const at = text.indexOf(subspace)
  expect(at).toBeGreaterThan(text.indexOf(space))
  if (text.includes('Groups')) {
    expect(at).toBeLessThan(text.indexOf('Groups'))
  }
})

test('« Create in space » of a space opens Create for that space, each kind in it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Hub ${stamp}`
  const channel = `Hub leaf ${stamp}`
  const { spaceId } = await createSpaceWithChannel(space, channel)
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: channel })
  ).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, channel)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })

  await screen.getByRole('button', { name: `Create in space ${space}` }).click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
  ).toBeVisible()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expect(screen.getByTestId('create-search')).toBeVisible()
  await screen.getByTestId('create-search').fill('bo')
  const bob = screen.getByTestId('create-contact').filter({ hasText: /bob/i })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-search').fill('')

  const parentInUrl = (): Promise<string | null> =>
    browser.evaluate(() =>
      new URLSearchParams(window.location.search).get('parent')
    )
  for (const kind of ['group', 'feed', 'space', 'page']) {
    await screen.getByTestId(`create-${kind}`).click()
    await expect.poll(parentInUrl).toBe(spaceId)
    await browser.evaluate(() => {
      window.history.back()
    })
    await expect(
      screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
    ).toBeVisible()
  }

  await screen.getByTestId('create-feed').click()
  await expect(
    screen.getByRole('combobox', { name: 'In the space' })
  ).toHaveText(new RegExp(space))
  await browser.evaluate(() => {
    window.history.back()
  })

  await screen.getByTestId('create-back').click()
  await expect(screen.getByTestId('timeline')).toBeVisible()
  await expect(screen.getByTestId('create-hub')).toHaveCount(0)
})

test('« Create in space » of a space offers the contacts, and one opens its direct conversation', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Hub people ${stamp}`
  await createSpaceWithChannel(space, `Hub people leaf ${stamp}`)
  await signIn({ app, browser, screen })
  const addRoom = screen.getByRole('button', {
    name: `Create in space ${space}`
  })
  await expect(addRoom).toBeVisible({ timeout: 30_000 })

  await addRoom.click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
  ).toBeVisible()
  await screen.getByTestId('create-search').fill('bo')
  const bob = screen.getByTestId('create-contact').filter({ hasText: /bob/i })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  await bob.first().click()

  await expect(screen.getByTestId('create-hub')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  expect(
    await browser.evaluate(() =>
      new URLSearchParams(window.location.search).get('parent')
    )
  ).toBeNull()
})

test('a new channel or subspace is offered only in the spaces the user may add a room to', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const own = `Own space ${stamp}`
  const foreign = `Foreign space ${stamp}`
  await createSpaceWithChannel(own, `Own leaf ${stamp}`)
  await bobSpaceAliceJoined(foreign)
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: foreign })
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByRole('button', { name: `Hide the rooms of ${foreign}` })
  ).toHaveCount(0)
  const addRoom = (name: string) =>
    screen.getByRole('button', { name: `Create in space ${name}` })
  await expect(addRoom(own)).toBeVisible()
  await expect(addRoom(foreign)).toHaveCount(0)

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByRole('combobox', { name: 'In the space' }).click()
  const options = screen.getByRole('option')
  await expect(options.filter({ hasText: own })).toBeVisible()
  await expect(options.filter({ hasText: foreign })).toHaveCount(0)
  await browser.keyboard.press('Escape')
})

test('a space opens on what it is and what to do there, not on a conversation', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Landing ${stamp}`
  const { spaceId } = await createSpaceWithChannel(space, `Chan ${stamp}`)
  await aliceSays(spaceId, `old words ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, space)

  const landing = screen.getByTestId('space-landing')
  await expect(landing).toContainText(space, { timeout: 30_000 })
  await expect(landing).toContainText('Private space')
  await expect(landing).toContainText('1 member')
  const centre = async (testId: string): Promise<number> => {
    const box = await screen.getByTestId(testId).boundingBox()
    return box ? box.y + box.height / 2 : Number.NaN
  }
  await expect
    .poll(async () =>
      Math.abs((await centre('space-landing')) - (await centre('timeline')))
    )
    .toBeLessThan(16)
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0)
  await expect(screen.getByTestId('message')).toHaveCount(0)
  await expectNoAxeViolations(browser)

  await landing.getByTestId('space-invite').click()
  await expect(screen.getByTestId('add-members-submit')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('add-members-submit')).toHaveCount(0)

  await expect(landing.getByTestId('space-channels')).toContainText(
    `Chan ${stamp}`,
    { timeout: 30_000 }
  )

  await landing.getByTestId('space-open-info').click()
  const info = screen.getByTestId('info-panel')
  await expect(info.getByTestId('space-channels')).toContainText(
    `Chan ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(info.getByTestId('info-search')).toBeVisible()
  await expect(info.getByTestId('info-more')).toBeVisible()
  await expect(info.getByTestId('info-message')).toHaveCount(0)
  await expect(info.getByTestId('info-video')).toHaveCount(0)
  await expect(info).not.toContainText('GIFs')
  await expect(info.getByTestId('leave-room')).toHaveText('Leave space')
  await screen.getByTestId('info-back').click()

  await expect(screen.getByTestId('space-create-channel')).toHaveText(
    'New group chat'
  )
  await screen.getByTestId('space-create-channel').click()
  await expect.poll(() => browser.url()).toContain('/new/')
  expect(decodeURIComponent(await browser.url())).toContain(spaceId)

  await openRoom({ screen }, space)
  const channels = landing.getByTestId('space-channels')
  await expect(channels.getByRole('button', { name: 'Open' })).toHaveCount(0)
  await channels
    .getByTestId('space-channel')
    .filter({ hasText: `Chan ${stamp}` })
    .click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Chan ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
})

test('the calls of a space keep their thread under its card', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Calls ${stamp}`
  const spaceId = await bobSpaceAliceJoined(space)
  await bobSays(spaceId, `plain words ${stamp}`)
  await bobOpensCallThread(spaceId, `Call of ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, space)

  await expect(screen.getByTestId('space-landing')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('timeline')).toContainText(
    'Meeting started at',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('timeline')).not.toContainText(
    `plain words ${stamp}`
  )
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
})

test('« Add members » of a channel offers the members of its space before any typing', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const channel = `Members chan ${stamp}`
  const { spaceId } = await createSpaceWithChannel(
    `Members space ${stamp}`,
    channel
  )
  await aliceInvitesBob(spaceId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, channel)
  await showRoomInfo({ screen })

  await screen.getByTestId('invite-member').click({ timeout: 30_000 })
  await expect(
    screen.getByTestId('add-member-option').filter({ hasText: 'bob' }).first()
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByTestId('add-member-option').filter({ hasText: 'alice' })
  ).toHaveCount(0)
})

test('a sub-space open to the members of a space shows under it before it is joined, a private one never', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Parent ${stamp}`
  const open = `Open branch ${stamp}`
  const members = `Members branch ${stamp}`
  const closed = `Closed branch ${stamp}`
  const { publicId } = await bobSpaceWithSubspaces(space, open, members, closed)
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: space })
  ).toBeVisible({ timeout: 30_000 })

  const joinable = screen
    .getByTestId('joinable-subspace-row')
    .filter({ hasText: open })
  await expect(joinable).toBeVisible({ timeout: 30_000 })
  await expect(joinable).toContainText('Join')
  await expect(
    screen.getByTestId('joinable-subspace-row').filter({ hasText: members })
  ).toBeVisible()
  await expect(
    screen.getByTestId('joinable-subspace-row').filter({ hasText: closed })
  ).toHaveCount(0)

  await joinable.click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: open })
  ).toBeVisible({ timeout: 30_000 })
  await expect(joinable).toHaveCount(0)
  await expect
    .poll(() => browser.evaluate(() => decodeURIComponent(location.pathname)))
    .toContain(publicId)
})

test('« In the space » offers « No space » and the spaces, and a room made in one shows under it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Pick space ${stamp}`
  const made = `Picked ${stamp}`
  await createSpaceWithChannel(space, `Pick leaf ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: space })
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  const field = screen.getByTestId('create-parent-select')
  await expect(field).toContainText('No space', { timeout: 30_000 })

  await field.click()
  await expect(screen.getByTestId('create-parent-none')).toContainText(
    'No space'
  )
  await expect(screen.getByTestId('create-parent-none')).not.toContainText(
    'None'
  )
  await expect(
    screen.getByTestId('create-parent-space').filter({ hasText: space })
  ).toBeVisible()
  await expectNoAxeViolations(browser)

  await screen
    .getByTestId('create-parent-space')
    .filter({ hasText: space })
    .click()
  await expect(field).toContainText(space)

  await screen.getByLabel('Group name').fill(made)
  await screen.getByTestId('create-submit').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: made })
  ).toBeVisible({ timeout: 30_000 })
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: made })
  ).toHaveCount(0)
})
