// A space that is not pinned sits where its most recent room would and moves
// as a block with its channels (D190); its row shows the time of the most
// recent message among itself and its rooms.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceSays, createRoom, createSpaceWithChannel } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a space follows its most recent channel in the list and shows its time', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const space = `Block ${stamp}`
  const channel = `Leaf ${stamp}`
  const alone = `Alone ${stamp}`
  const { channelId } = await createSpaceWithChannel(space, channel)
  // A room outside any space, with a message after everything of the space
  await createRoom(alone, 'more recent than the space')

  await signIn(fixtures)
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(alone)).toBeVisible({ timeout: 30_000 })
  await expect(row(channel)).toBeVisible({ timeout: 30_000 })

  // The names of the rows, from the top of the list down: the rooms of
  // other tests may sit around these three, never between a space and its
  // channel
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

  // The room alone is the most recent: the space and its channel are under it
  await expect
    .poll(async () => {
      const now = await order()
      return now.alone !== -1 && now.alone < now.space
    })
    .toBe(true)
  expect((await order()).channel).toBe((await order()).space + 1)

  await aliceSays(channelId, 'the channel is now the most recent')

  // The space goes above the room alone, its channel right under it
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

  // The row of the space shows the time of that message, as its channel does
  const channelTime = row(channel).getByTestId('room-time')
  await expect(channelTime).toHaveText(/\d{1,2}:\d{2}/)
  const time = (await channelTime.textContent()) ?? ''
  await expect(row(space).getByTestId('room-time')).toHaveText(time)
})
