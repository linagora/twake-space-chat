import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, untilUnlocked } from './flows'

type Box = { x: number; y: number; width: number; height: number } | null

// The top of the left column is one component in every tab (D343): going
// from Contacts to Chat moves neither the title nor the search, in either
// density
test('the title and the search keep their place between Contacts and Chat', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await untilUnlocked({ screen })

  const title = screen.getByTestId('sidebar-title')
  const search = screen.getByTestId('sidebar-search')
  const boxes = async (): Promise<[Box, Box]> => [
    await title.boundingBox(),
    await search.boundingBox()
  ]
  // The width of the title follows its words: its left, top and height stay
  const place = ([t, s]: [Box, Box]): unknown => [
    t && { x: t.x, y: t.y, height: t.height },
    s
  ]
  const compare = async (): Promise<void> => {
    await screen.getByTestId('nav-chat').click()
    await expect(search).toBeVisible()
    await expect(title).toHaveText(/./)
    const chat = await boxes()
    await screen.getByTestId('nav-contacts').click()
    await expect(screen.getByTestId('contacts-search')).toBeVisible()
    expect(place(await boxes())).toEqual(place(chat))
    await expectNoAxeViolations(browser)
  }

  await compare()

  // Compact: smaller, the same in both tabs
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-compact').click()
  await compare()
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-comfortable').click()
})

// One focus outline for the search of the room list: the blue line of the
// whole pill, never a square ring around the input inside it
test('a focused search draws its line around the pill, nothing around the input', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await untilUnlocked({ screen })

  await screen.getByTestId('sidebar-search').getByRole('textbox').click()

  const drawn = await browser.evaluate(() => {
    const input = document.querySelector('[data-testid="sidebar-search"] input')
    const pill = input?.closest('.MuiPaper-root')
    if (!input || !pill) return null
    const rings: string[] = []
    for (let el: Element | null = input; el && el !== pill;) {
      if (getComputedStyle(el).outlineStyle !== 'none') rings.push(el.className)
      el = el.parentElement
    }
    return { rings, pillLine: getComputedStyle(pill).boxShadow }
  })
  expect(drawn?.rings).toEqual([])
  expect(drawn?.pillLine).toContain('inset')
})
