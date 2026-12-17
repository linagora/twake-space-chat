import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceSays, createRoom, createSpaceWithChannel } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a space follows its most recent channel in the list, its row without a time', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Block ${stamp}`
  const channel = `Leaf ${stamp}`
  const alone = `Alone ${stamp}`
  const { channelId } = await createSpaceWithChannel(space, channel)
  await createRoom(alone, 'more recent than the space')

  await signIn({ app, browser, screen })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(alone)).toBeVisible({ timeout: 30_000 })
  await expect(row(channel)).toBeVisible({ timeout: 30_000 })

  const order = async (): Promise<{
    space: number
    channel: number
    alone: number
  }> => {
    const names = await browser.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          '[data-testid="room-row"] [data-testid="room-name"]'
        ),
        name => name.textContent ?? ''
      )
    )
    const at = (name: string): number =>
      names.findIndex(text => text.includes(name))
    return { space: at(space), channel: at(channel), alone: at(alone) }
  }

  await expect
    .poll(async () => {
      const now = await order()
      return now.alone !== -1 && now.alone < now.space
    })
    .toBe(true)
  expect((await order()).channel).toBe((await order()).space + 1)

  await aliceSays(channelId, 'the channel is now the most recent')

  await expect
    .poll(
      async () => {
        const now = await order()
        return now.space !== -1 && now.space < now.alone
      },
      { timeout: 30_000 }
    )
    .toBe(true)
  const after = await order()
  expect(after.channel).toBe(after.space + 1)
  expect(after.channel).toBeLessThan(after.alone)

  await expect(row(channel).getByTestId('room-time')).toHaveText(
    /\d{1,2}:\d{2}/
  )
  const spaceRow = row(space).filter({ hasNotText: channel })
  await expect(spaceRow.getByTestId('room-time')).toHaveCount(0)
  await expect(spaceRow.getByTestId('space-summary')).toHaveText('1 room')
})
