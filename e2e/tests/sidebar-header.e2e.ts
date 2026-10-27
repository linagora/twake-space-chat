import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

type Box = { x: number; y: number; width: number; height: number } | null

// The top of the left column is one component in every tab (D343): going
// from Contacts to Chat moves neither the title nor the search, in either
// density
test('the title and the search keep their place between Contacts and Chat', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // The notice of the device being unlocked, above the list, goes first
  await expect(screen.getByTestId('unlocking')).toHaveCount(0, {
    timeout: 60_000
  })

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
    await expect(title).toHaveText(/./)
    const chat = await boxes()
    await screen.getByTestId('nav-contacts').click()
    await expect(screen.getByTestId('contacts-search')).toBeVisible()
    expect(place(await boxes())).toEqual(place(chat))
    await expectNoAxeViolations(fixtures.browser)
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
