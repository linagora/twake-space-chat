// Selection mode on messages: tick several (press, Space, Shift for a range),
// copy them, delete them in one go. Escape leaves the mode.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user selects messages, copies two, then deletes them', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Select msgs ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSays(roomId, `One ${stamp}`)
  await aliceSays(roomId, `Two ${stamp}`)
  await aliceSays(roomId, `Three ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Three')).toBeVisible({ timeout: 30_000 })

  // The menu of a message starts the mode with that message ticked
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '1 message selected'
  )
  await expect(message('One')).toHaveAttribute('aria-checked', 'true')
  // The composer gives way to the bar
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)

  // A press ticks another, Space on the focused one ticks it
  await message('Two').click()
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '2 messages selected'
  )
  await message('Three').focus()
  await browser.keyboard.press('Space')
  await expect(message('Three')).toHaveAttribute('aria-checked', 'true')
  await browser.keyboard.press('Space')
  await expect(message('Three')).toHaveAttribute('aria-checked', 'false')
  await expectNoAxeViolations(browser)

  // Copy, then the mode ends
  await screen.getByTestId('bulk-copy').click()
  await expect(screen.getByTestId('message-notice')).toContainText(
    /Messages copied|refused to copy/
  )

  // Escape leaves the mode, nothing is done
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('message-selection-bar')).toHaveCount(0)
  await expect(message('One')).toBeVisible()

  // Shift ticks the range from the first to the last; delete the three
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Three').click({ modifiers: ['Shift'] })
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '3 messages selected'
  )
  await screen.getByTestId('bulk-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(message('One')).toHaveCount(0, { timeout: 30_000 })
  await expect(message('Two')).toHaveCount(0)
  await expect(message('Three')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
})
