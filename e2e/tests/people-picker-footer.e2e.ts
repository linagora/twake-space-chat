// The picker of several people (asked by Clément, 2026-12-02): the people
// picked show in the footer, over the action button that counts them, so the
// first pick no longer moves the rows; on a phone nothing shows a scroll bar.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import { overflowsWidth } from './layout'
import { createRoom, createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Picks people of another server by their whole id: no directory needed. */
async function pickTyped(
  { screen }: Pick<Fixtures, 'screen'>,
  prefix: string,
  count: number
): Promise<void> {
  for (let index = 1; index <= count; index += 1) {
    const id = `@guest${String(index)}:partner.example`
    await screen.getByTestId(`${prefix}-search`).fill(id)
    await screen
      .getByTestId(`${prefix}-option`)
      .filter({ hasText: id })
      .first()
      .click({ timeout: 30_000 })
    await expect(screen.getByTestId(`${prefix}-picked-person`)).toHaveCount(
      index
    )
  }
}

interface Scrollers {
  /** Of the list, then of the strip: null when none scrolls. */
  listBar: string | null
  stripBar: string | null
  /** Whatever else overflows in the picker and draws its bar. */
  others: number
  stripOverflows: boolean
  /** The last person picked is whole in the strip. */
  isNewestInView: boolean
  isFooterInList: boolean | null
  /** The strip still scrolls, there and back. */
  stripScrolls: boolean
}

/**
 * The boxes of the picker that scroll. The browser of the runner draws no bar
 * at all: their style is read, not the room a bar takes.
 */
const scrollersOf = (
  { browser }: Pick<Fixtures, 'browser'>,
  rootId: string,
  prefix: string
): Promise<Scrollers | null> =>
  browser.evaluate(
    ({ rootId, prefix }) => {
      const find = (id: string): HTMLElement | null =>
        document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
      const scrolls = (element: Element, axis: 'X' | 'Y'): boolean =>
        /auto|scroll/.test(
          getComputedStyle(element)[axis === 'X' ? 'overflowX' : 'overflowY']
        )
      const isBarHidden = (element: Element): boolean =>
        getComputedStyle(element).scrollbarWidth === 'none' ||
        getComputedStyle(element, '::-webkit-scrollbar').display === 'none'
      const bar = (element: Element | null): string | null =>
        element ? (isBarHidden(element) ? 'none' : 'shown') : null
      const root = find(rootId)
      const footer = find(`${prefix}-footer`)
      const strip = find(`${prefix}-picked`)
      const last = [
        ...document.querySelectorAll(`[data-testid="${prefix}-picked-person"]`)
      ].at(-1)
      if (!root || !footer || !strip || !last) return null
      let list = find(`${prefix}-option`)?.parentElement ?? null
      while (list && !scrolls(list, 'Y')) list = list.parentElement
      let row: HTMLElement | null = last.parentElement
      while (row && row !== footer && !scrolls(row, 'X'))
        row = row.parentElement
      const line = row ?? strip
      const box = line.getBoundingClientRect()
      const newest = last.getBoundingClientRect()
      const at = line.scrollLeft
      line.scrollLeft = 0
      const start = line.scrollLeft
      line.scrollLeft = at
      return {
        listBar: bar(list),
        stripBar: bar(line),
        others: [...root.querySelectorAll('*')].filter(
          element =>
            ((scrolls(element, 'Y') &&
              element.scrollHeight > element.clientHeight) ||
              (scrolls(element, 'X') &&
                element.scrollWidth > element.clientWidth)) &&
            !isBarHidden(element)
        ).length,
        stripOverflows: line.scrollWidth > line.clientWidth,
        isNewestInView:
          newest.left >= box.left - 1 && newest.right <= box.right + 1,
        isFooterInList: list ? list.contains(footer) : null,
        stripScrolls: start === 0 && at > 0 && line.scrollLeft === at
      }
    },
    { rootId, prefix }
  )

interface Geometry {
  /** The strip and its scroller against the paper (or pane): left, right. */
  stripEdges: { strip: number[]; scroller: number[] } | null
  /** Room left of the first pill at the start, right of the last at the end. */
  firstLeft: number
  lastRight: number
  /** Between two consecutive rows, and down to the avatar of the second. */
  rowGap: number | null
  avatarGap: number | null
}

/**
 * Pure layout, so read from boxes: the strip runs edge to edge with 16 px
 * before the first and after the last pill, and the rows of the list do not
 * touch each other (asked by Clément, 2026-12-02).
 */
const geometryOf = (
  { browser }: Pick<Fixtures, 'browser'>,
  rootId: string,
  prefix: string
): Promise<Geometry | null> =>
  browser.evaluate(
    ({ rootId, prefix }) => {
      const find = (id: string): HTMLElement | null =>
        document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
      const strip = find(`${prefix}-picked`)
      const footer = find(`${prefix}-footer`)
      const pills = [
        ...document.querySelectorAll(`[data-testid="${prefix}-picked-person"]`)
      ]
      if (!strip || !footer || pills.length === 0) return null
      const paper =
        strip.closest<HTMLElement>('.MuiDialog-paper') ?? find(rootId)
      if (!paper) return null
      let line: HTMLElement | null = pills[0].parentElement
      while (
        line &&
        line !== footer &&
        !/auto|scroll/.test(getComputedStyle(line).overflowX)
      )
        line = line.parentElement
      const scroller = line ?? strip
      const edges = (element: Element): number[] => {
        const box = element.getBoundingClientRect()
        const outer = paper.getBoundingClientRect()
        return [box.left - outer.left, box.right - outer.right]
      }
      scroller.scrollLeft = 0
      const firstLeft =
        pills[0].getBoundingClientRect().left -
        scroller.getBoundingClientRect().left
      scroller.scrollLeft = scroller.scrollWidth
      const lastRight =
        scroller.getBoundingClientRect().right -
        pills[pills.length - 1].getBoundingClientRect().right
      const rows = document.querySelectorAll(`[data-testid="${prefix}-option"]`)
      const [one, two] = [rows[0], rows[1]]
      const avatar = two?.querySelector('.MuiAvatar-root, img') ?? two
      return {
        stripEdges: { strip: edges(strip), scroller: edges(scroller) },
        firstLeft,
        lastRight,
        rowGap: two
          ? two.getBoundingClientRect().top - one.getBoundingClientRect().bottom
          : null,
        avatarGap: two
          ? avatar.getBoundingClientRect().top -
            one.getBoundingClientRect().bottom
          : null
      }
    },
    { rootId, prefix }
  )

async function expectLayout(
  fixtures: Fixtures,
  rootId: string,
  prefix: string
): Promise<void> {
  // The strip runs from edge to edge of the paper, 1 px apart at most
  await expect
    .poll(
      async () => {
        const g = await geometryOf(fixtures, rootId, prefix)
        return g
          ? [...g.stripEdges.strip, ...g.stripEdges.scroller].every(
              edge => Math.abs(edge) <= 1
            )
          : null
      },
      { timeout: 10_000 }
    )
    .toBe(true)
  const g = await geometryOf(fixtures, rootId, prefix)
  // 16 px (12 to 20) before the first pill and after the last one
  expect(g?.firstLeft).toBeGreaterThanOrEqual(15)
  expect(g?.firstLeft).toBeLessThanOrEqual(17)
  expect(g?.lastRight).toBeGreaterThanOrEqual(12)
  expect(g?.lastRight).toBeLessThanOrEqual(20)
  // The separator between two rows does not touch them
  expect(g?.rowGap).toBeGreaterThanOrEqual(1)
  expect(g?.avatarGap).toBeGreaterThanOrEqual(3)
}

async function openAddMembers(fixtures: Fixtures, name: string): Promise<void> {
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  await fixtures.screen.getByTestId('invite-member').click({ timeout: 30_000 })
  await expect(
    fixtures.screen.getByTestId('add-member-option').first()
  ).toBeVisible({ timeout: 30_000 })
}

test('« Add members » keeps its rows in place and shows the people picked in its footer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Picker ${String(Date.now())}`
  await createRoomAlone(name, 'Who joins us?')
  await browser.setViewport({ width: 1280, height: 720 })
  await signIn({ app, browser, screen })
  await openAddMembers({ app, browser, screen }, name)

  // The room under the title
  const room = screen.getByTestId('add-members-room')
  await expect(room).toContainText(name)
  await expect(room).toContainText('1 member')

  // The first pick moves no row, and is counted in the button
  const submit = screen.getByTestId('add-members-submit')
  const first = screen.getByTestId('add-member-option').first()
  await expect(submit).toHaveText('Add')
  await expect(screen.getByTestId('add-member-select-all')).toHaveCount(0)
  const before = await first.boundingBox()
  await first.click()
  await expect(submit).toHaveText('Add (1)')
  await expect(
    screen
      .getByTestId('add-member-footer')
      .getByTestId('add-member-picked-person')
  ).toHaveCount(1)
  // Once the strip is unfolded
  await expect
    .poll(
      async () =>
        (await screen.getByTestId('add-member-picked').boundingBox())?.height
    )
    .toBeGreaterThan(24)
  const after = await first.boundingBox()
  expect(before).not.toBeNull()
  expect(Math.abs((after?.y ?? -999) - (before?.y ?? 999))).toBeLessThan(1)

  // Two rows picked: edge to edge strip, rows apart, at 1280 px
  await screen.getByTestId('add-member-option').nth(1).click()
  await expect(submit).toHaveText('Add (2)')
  await expectLayout(
    { app, browser, screen },
    'add-members-dialog',
    'add-member'
  )

  // Somebody of another server shows their whole id and « External »
  await screen.getByTestId('add-member-search').fill('@nora:partner.example')
  const nora = screen
    .getByTestId('add-member-option')
    .filter({ hasText: '@nora:partner.example' })
  await expect(nora.first()).toContainText('External')

  // Nobody found: how to invite them all the same
  await screen.getByTestId('add-member-search').fill('qzxwv')
  await expect(
    screen.getByTestId('add-members-dialog').getByText(/@name:server/)
  ).toBeVisible({ timeout: 30_000 })
  await expectNoAxeViolations(browser)

  // « Clear all » empties the pick
  await screen.getByRole('button', { name: 'Clear all' }).click()
  await expect(submit).toHaveText('Add')
  await expect(submit).toBeDisabled()
})

test('« Add members » shows who is already in the room, greyed, with a search only', async ({
  app,
  browser,
  screen
}) => {
  const name = `Already in ${String(Date.now())}`
  // Bob is in it
  await createRoom(name, 'We are two')
  await signIn({ app, browser, screen })
  await openAddMembers({ app, browser, screen }, name)

  const bob = screen
    .getByTestId('add-member-option')
    .filter({ hasText: '@bob' })
  await expect(bob).toHaveCount(0)
  await screen.getByTestId('add-member-search').fill('bob')
  await expect(bob).toContainText('Already a member', { timeout: 30_000 })
  await expect(bob).toBeDisabled()
})

test('on a phone the pickers scroll without a scroll bar, the newest pick in view', async ({
  app,
  browser,
  screen
}) => {
  const name = `Phone picker ${String(Date.now())}`
  await createRoomAlone(name, 'Who joins us?')
  await browser.setViewport({ width: 390, height: 600 })
  await signIn({ app, browser, screen })

  const check = async (rootId: string, prefix: string): Promise<void> => {
    await pickTyped({ screen }, prefix, 8)
    await expect
      .poll(() => scrollersOf({ browser }, rootId, prefix), { timeout: 10_000 })
      .toEqual({
        listBar: 'none',
        stripBar: 'none',
        others: 0,
        stripOverflows: true,
        isNewestInView: true,
        isFooterInList: false,
        stripScrolls: true
      })
    expect(await overflowsWidth(browser)).toBe(false)
    await expectLayout({ app, browser, screen }, rootId, prefix)
    await expectNoAxeViolations(browser)
  }

  // New group
  await screen.getByTestId('create-room').click({ timeout: 30_000 })
  await screen.getByTestId('create-group').click()
  await expect(screen.getByTestId('create-people-option').first()).toBeVisible({
    timeout: 30_000
  })
  await check('create-group-people', 'create-people')
  await expect(screen.getByTestId('create-group-next')).toHaveText('Next (8)')
  await browser.setViewport({ width: 1280, height: 720 })
  await expectLayout(
    { app, browser, screen },
    'create-group-people',
    'create-people'
  )
  await browser.setViewport({ width: 390, height: 600 })
  await screen.getByTestId('create-cancel').click()

  // Add members
  await app.open('/')
  await openAddMembers({ app, browser, screen }, name)
  await check('add-members-dialog', 'add-member')
  await expect(screen.getByTestId('add-members-submit')).toHaveText('Add (8)')

  // The list itself scrolls to its end
  const scrolled = await browser.evaluate(() => {
    let list =
      document.querySelector('[data-testid="add-member-option"]')
        ?.parentElement ?? null
    while (list && !/auto|scroll/.test(getComputedStyle(list).overflowY))
      list = list.parentElement
    if (!list) return null
    list.scrollTop = list.scrollHeight
    return list.scrollTop
  })
  expect(scrolled).toBeGreaterThan(0)
  await browser.setViewport({ width: 1280, height: 720 })
  await expectLayout(
    { app, browser, screen },
    'add-members-dialog',
    'add-member'
  )
})
