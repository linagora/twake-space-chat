// An empty broadcast channel: under the mascot, the day it was made, its
// name, what a broadcast channel is for, and a button that invites its followers.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceBroadcastBobJoined } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an empty broadcast channel says when it was made, what it is for and invites followers', async fixtures => {
  const { screen } = fixtures
  const name = `Announce empty ${String(Date.now())}`
  await aliceBroadcastBobJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const card = screen.getByTestId('empty-conversation')
  await expect(card).toContainText(`Channel "${name}" is created`)
  await expect(card).toContainText(/\d{2}\/\d{2}\/\d{2}/)
  await expect(card).toContainText('Only the owner and moderators post in it')

  await card.getByTestId('invite-followers').click()
  await expect(screen.getByTestId('add-members-submit')).toBeVisible()
})

test('an empty conversation is centred in the conversation area', async fixtures => {
  const { screen } = fixtures
  const name = `Announce centred ${String(Date.now())}`
  await aliceBroadcastBobJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByTestId('empty-conversation')).toBeVisible({
    timeout: 30_000
  })
  const card = await screen.getByTestId('empty-conversation').boundingBox()
  const area = await screen.getByTestId('timeline').boundingBox()
  if (!card || !area) throw new Error('no box')
  const dx = card.x + card.width / 2 - (area.x + area.width / 2)
  const dy = card.y + card.height / 2 - (area.y + area.height / 2)
  expect(Math.abs(dx)).toBeLessThan(40)
  expect(Math.abs(dy)).toBeLessThan(40)
})

test('an empty channel and the nothing-selected pane share one card style', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Announce card ${String(Date.now())}`
  await aliceBroadcastBobJoined(name)
  await signIn(fixtures)

  // Nothing selected: the mascot sits in the shared card
  const cardOf = (testId: string) =>
    browser.evaluate((id: string) => {
      const el = document.querySelector(`[data-testid="${id}"]`)
      const card = id === 'empty-illustration' ? el?.parentElement : el
      const s = card ? getComputedStyle(card) : undefined
      return s && `${s.borderTopWidth} ${s.borderRadius} ${s.paddingTop}`
    }, testId)
  await expect(screen.getByTestId('empty-illustration')).toBeVisible({
    timeout: 30_000
  })
  const none = await cardOf('empty-illustration')
  expect(none).toMatch(/^1px 14px /)

  await openRoom(fixtures, name)
  await expect(screen.getByTestId('empty-conversation')).toBeVisible()
  expect(await cardOf('empty-conversation')).toBe(none)
})
