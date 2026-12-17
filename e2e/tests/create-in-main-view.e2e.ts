// The Create flow takes the main view in place of the open room, the room
// list beside it, and back returns to the room (D326, reverses D232); the
// contacts are the rows of the Contacts tab, and the list has no « Browse
// public groups ». The page takes the whole width of the main view (D340);
// the fields of a form a centred column of 680 px (D361).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a group is created in the main view, the room list beside it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Stays ${stamp}`
  const name = `Made ${stamp}`
  await createRoom(room, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('browse-public-rooms')).toHaveCount(0)
  await openRoom({ screen }, room)
  await expect(
    screen.getByTestId('timeline').getByText(`Hello ${stamp}`)
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-hub')).toBeVisible()
  // The room list stays; the conversation gives its place to Create
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expect(screen.getByTestId('timeline')).toHaveCount(0)
  await expect(screen.getByTestId('create-contact').first()).toBeVisible({
    timeout: 30_000
  })
  // The page fills the main view to its right edge, not a column in its
  // centre (D340, updates D326)
  const edges = await browser.evaluate(() => {
    const list = document.querySelector('[data-testid="room-list"]')!
    const hub = document.querySelector('[data-testid="create-hub"]')!
    return {
      gap:
        hub.getBoundingClientRect().left - list.getBoundingClientRect().right,
      right: window.innerWidth - hub.getBoundingClientRect().right
    }
  })
  expect(edges.gap).toBeLessThan(48)
  expect(edges.right).toBeLessThan(48)
  // Back returns to the room
  await screen.getByTestId('create-back').click()
  await expect(
    screen.getByTestId('timeline').getByText(`Hello ${stamp}`)
  ).toBeVisible()

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  // The steps of a group are in the centre, in place of the conversation;
  // the room list is back at the left (workshop 1.3)
  await expect(screen.getByTestId('create-group-people')).toBeVisible()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await expect(screen.getByTestId('timeline')).toHaveCount(0)
  await screen.getByTestId('create-group-next').click()
  await expect(screen.getByTestId('create-name')).toBeVisible()
  // The page still fills the main view; its fields and button are a column
  // of 680 px in its centre, the button at the right edge of it (D361)
  const form = await browser.evaluate(() => {
    const box = (id: string): DOMRect =>
      document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect()
    const list = box('room-list')
    const page = box('create-room-view')
    const field = box('create-name')
    const submit = box('create-submit')
    return {
      gap: page.left - list.right,
      right: window.innerWidth - page.right,
      field: field.width,
      centre: Math.abs(
        (field.left + field.right) / 2 - (page.left + page.right) / 2
      ),
      button: Math.abs(submit.right - field.right)
    }
  })
  expect(form.gap).toBeLessThan(48)
  expect(form.right).toBeLessThan(48)
  expect(form.field).toBeLessThanOrEqual(680)
  expect(form.centre).toBeLessThan(24)
  expect(form.button).toBeLessThan(4)
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
})

test('a new group opens as soon as it exists, with the person picked', async ({
  app,
  browser,
  screen
}) => {
  const name = `People ${Date.now()}`
  await signIn({ app, browser, screen })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await expect(screen.getByTestId('create-people-option').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('create-people-option').first().click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  // The person picked is invited behind the room: it joins the creator in
  // the list of members. (An invitation that fails is not cheap to force
  // from here: covered by the unit test of finishNewRoom.)
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-room-info').click()
  await screen.getByTestId('info-tab-members').click()
  await expect(screen.getByTestId('member').nth(1)).toBeVisible({
    timeout: 30_000
  })
})

test('the Create page and its button follow twake-mui: primary light icons of 48 px, a standard contained button (design review V2)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-hub')).toBeVisible()
  // Each kind says what it is (D379)
  await expect(screen.getByTestId('create-group')).toContainText(
    'A conversation where everyone can participate.'
  )
  await expect(screen.getByTestId('create-feed')).toContainText(
    'A channel where only authorized members can post.'
  )
  await expect(screen.getByTestId('create-space')).toContainText(
    'A collection of related chats, channels and users.'
  )
  await expect(screen.getByTestId('create-page')).toContainText(
    'Share updates with followers, with an optional public web page.'
  )

  const icon = await browser.evaluate(() => {
    const entry = document.querySelector('[data-testid="create-feed"]')!
    const round = entry.querySelector('[aria-hidden="true"]')!
    const style = getComputedStyle(round)
    const probe = document.createElement('span')
    probe.style.color = 'var(--twake-palette-primary-light)'
    document.body.append(probe)
    const light = getComputedStyle(probe).color
    probe.remove()
    return { width: style.width, background: style.backgroundColor, light }
  })
  expect(icon.width).toBe('48px')
  expect(icon.background).toBe(icon.light)

  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  const button = await browser.evaluate(() => {
    const el = document.querySelector('[data-testid="create-submit"]')!
    const style = getComputedStyle(el)
    const probe = document.createElement('span')
    probe.style.color = 'var(--twake-palette-primary-main)'
    document.body.append(probe)
    const main = getComputedStyle(probe).color
    probe.remove()
    return {
      background: style.backgroundColor,
      main
    }
  })
  expect(button.background).toBe(button.main)
})

test('in the dark theme, the icons of the Create page are not pale blue discs', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-dark').click()
  await app.open('/')
  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-group')).toBeVisible()

  // The disc, over the page behind it: dark, and the icon readable on it
  const ratio = (): Promise<number> =>
    browser.evaluate(() => {
      const disc = document.querySelector(
        '[data-testid="create-group"] [aria-hidden]'
      )
      if (!disc) return 0
      const channels = (color: string): number[] =>
        (color.match(/[\d.]+/g) ?? []).map(Number)
      const luminance = ([r, g, b]: number[]): number => {
        const [x, y, z] = [r, g, b].map(value => {
          const c = value / 255
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * x + 0.7152 * y + 0.0722 * z
      }
      let page = [0, 0, 0]
      for (let node = disc.parentElement; node; node = node.parentElement) {
        const [r, g, b, a = 1] = channels(
          getComputedStyle(node).backgroundColor
        )
        if (a === 1) {
          page = [r, g, b]
          break
        }
      }
      const [r, g, b, a = 1] = channels(getComputedStyle(disc).backgroundColor)
      const fill = [r, g, b].map((v, i) => v * a + page[i] * (1 - a))
      const icon = channels(getComputedStyle(disc).color)
      const [hi, lo] = [luminance(icon), luminance(fill)].sort((m, n) => n - m)
      return (hi + 0.05) / (lo + 0.05)
    })
  await expect.poll(ratio).toBeGreaterThanOrEqual(3)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-system').click()
})

test('people you already talk to are offered before any search, and the cross of a picked person is named (UX-2, A10Y-8, A10Y-3, D376)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  // A direct chat with the first contact makes that person someone talked to
  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-contact').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('create-contact').first().click()
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await expect(
    screen.getByRole('heading', { name: 'People you talk to' })
  ).toBeVisible({ timeout: 30_000 })
  const next = screen.getByTestId('create-group-next')
  await screen.getByTestId('create-people-option').first().click()
  await expect(next).toHaveText('Next (1)')
  // Picking a person leaves the search ready for the next name (A10Y-3),
  // and shows them in the strip of the people picked, in the footer
  await expect(screen.getByTestId('create-people-search')).toBeFocused()
  await expect(
    screen
      .getByTestId('create-people-footer')
      .getByTestId('create-people-picked-person')
  ).toHaveCount(1)
  await screen.getByTestId('create-people-option').nth(1).click()
  await expect(next).toHaveText('Next (2)')
  await expect(screen.getByTestId('create-people-picked-person')).toHaveCount(2)
  // The cross sits on the top corner of the avatar, whole, never under the
  // name where the strip cuts it (#935)
  const person = await screen
    .getByTestId('create-people-picked-person')
    .first()
    .boundingBox()
  const cross = await screen
    .getByTestId('create-people-picked-remove')
    .first()
    .boundingBox()
  const strip = await screen.getByTestId('create-people-picked').boundingBox()
  expect((cross?.y ?? 999) - (person?.y ?? 0)).toBeLessThan(8)
  expect(cross?.y ?? 0).toBeGreaterThanOrEqual(strip?.y ?? 999)
  // The cross of the strip deselects one and gives the focus back to the search
  await screen.getByTestId('create-people-picked-remove').first().click()
  await expect(screen.getByTestId('create-people-picked-person')).toHaveCount(1)
  await expect(next).toHaveText('Next (1)')
  await expect(screen.getByTestId('create-people-search')).toBeFocused()
  // A search says what it found (#729, WCAG 4.1.3)
  await screen.getByTestId('create-people-search').fill('zzz-nobody')
  await expect(
    screen.getByRole('status').filter({ hasText: '0 people found' })
  ).toHaveCount(1, { timeout: 30_000 })
})

test('every creation flow has « Cancel » right before « Create », same size, which leaves the flow (D407)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  for (const kind of ['feed', 'space', 'page']) {
    await screen.getByTestId('create-room').click()
    await screen.getByTestId(`create-${kind}`).click()
    await expect(screen.getByTestId('create-submit')).toBeVisible()
    const cancel = await screen
      .getByTestId('create-cancel-button')
      .boundingBox()
    const submit = await screen.getByTestId('create-submit').boundingBox()
    expect((cancel?.x ?? 0) + (cancel?.width ?? 0)).toBeLessThan(submit?.x ?? 0)
    expect(cancel?.height).toBe(submit?.height)
    expect(cancel?.width).toBe(submit?.width)
    await screen.getByTestId('create-cancel-button').click()
    await expect(screen.getByTestId('create-submit')).toHaveCount(0)
  }
  // A group: « Next » has its « Cancel », then the second step goes back
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await expect(screen.getByTestId('create-group-next')).toBeVisible()
  await expect(screen.getByTestId('create-cancel-button')).toBeVisible()
  await screen.getByTestId('create-group-next').click()
  await expect(screen.getByTestId('create-submit')).toBeVisible()
  await screen.getByTestId('create-cancel-button').click()
  await expect(screen.getByTestId('create-group-next')).toBeVisible()
  await screen.getByTestId('create-cancel-button').click()
  await expect(screen.getByTestId('create-group-next')).toHaveCount(0)
})
