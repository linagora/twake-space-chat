import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'

import {
  aliceSays,
  bobReacts,
  bobReadsUpToLast,
  bobSends,
  bobTypes,
  createRoom
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a row of the list shows who wrote last, what, when, and the ticks of the user', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Preview ${stamp}`
  const fromBob = `Lunch at noon? ${stamp}`
  const roomId = await createRoom(name, fromBob)
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(fromBob, {
    timeout: 30_000
  })
  await expect(row).toContainText(/bob/i)
  // A message of someone else carries no tick
  await expect(row.getByTestId('read-ticks')).toHaveCount(0)

  // The time shows once the count is gone (Clément, 2026-11-06)
  await openRoom({ screen }, name)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(row.getByTestId('room-time')).toHaveText(/\d{1,2}:\d{2}/)
  const mine = `Yes, see you there ${stamp}`
  await screen.getByTestId('composer-input').fill(mine)
  await screen.getByTestId('composer-send').click()

  await expect(row.getByTestId('room-preview')).toHaveText(mine)
  await expect(row).toContainText('You')
  // One tick once the server has it, two once bob read it
  await expect(row.getByRole('img', { name: 'Sent' })).toBeVisible({
    timeout: 30_000
  })
  await bobReadsUpToLast(roomId)
  await expect(row.getByRole('img', { name: 'Read' })).toBeVisible({
    timeout: 30_000
  })
})

test('a row says who is typing, then a reaction to a message of the user (Figma « Typing », « Reaction »)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Lively ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  const mine = await aliceSays(roomId, `My plan ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(`My plan ${stamp}`, {
    timeout: 30_000
  })

  // A short notice: the line comes back once it ends
  await bobTypes(roomId, 5_000)
  await expect(row.getByTestId('room-row-detail')).toHaveText(
    /bob is typing…/i,
    {
      timeout: 30_000
    }
  )

  await expect(row.getByTestId('room-row-detail')).toHaveCount(0, {
    timeout: 30_000
  })

  await bobReacts(roomId, mine, '👍')
  await expect(row.getByTestId('room-preview')).toHaveText(
    'Reacted 👍 to your message',
    { timeout: 30_000 }
  )
})

test('a muted room shows a crossed-out speaker beside its name', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Quiet ${stamp}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-muted')).toHaveCount(0)

  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()

  await expect(row.getByRole('img', { name: 'Mentions only' })).toBeVisible({
    timeout: 30_000
  })
})

test('the compact view keeps the last message beside a smaller avatar', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Reduced ${stamp}`
  await createRoom(name, `Still here? ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toBeVisible({ timeout: 30_000 })

  /** The height of the row, the weight of its name, the size of its last message. */
  const measure = (): Promise<{
    height: number
    weight: string
    previewSize: number
  }> =>
    browser.evaluate((room: string) => {
      const found = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].find(element => element.textContent.includes(room))
      const title = found?.querySelector('[data-testid="room-name"]')
      const preview = found?.querySelector('[data-testid="room-preview"]')
      if (!found || !title) throw new Error('no row')
      return {
        height: Math.round(found.getBoundingClientRect().height),
        weight: getComputedStyle(title).fontWeight,
        previewSize: preview
          ? parseFloat(getComputedStyle(preview).fontSize)
          : Number.NaN
      }
    }, name)
  const full = await measure()
  // Never bold, unread or not (D190): the count says it
  expect(full.weight).toBe('500')

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('density-compact').click()
  await expect(screen.getByTestId('density-compact')).toBeChecked()
  await screen.getByTestId('nav-chat').click()

  // In between (D261): a 32 px avatar, the last message still shown
  await expect(row.getByTestId('unread-badge')).toBeVisible()
  await expect(row.getByTestId('room-preview')).toBeVisible()
  // No time while the badge shows, compact too (2026-11-06)
  await expect(row.getByTestId('room-time')).not.toBeVisible()
  const reduced = await measure()
  expect(reduced.height).toBeLessThan(full.height)
  expect(reduced.weight).toBe('500')
  // The last message 2 px smaller than in the comfortable view: the name
  // stands out (Clément, 2026-11-06)
  expect(full.previewSize - reduced.previewSize).toBe(2)

  // The choice is kept on this device
  await openRoom({ screen }, name)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(row.getByTestId('room-time')).toBeVisible()
  expect((await measure()).weight).toBe('500')
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('density-compact')).toBeChecked()
  await screen.getByTestId('density-comfortable').click()
  await expect(screen.getByTestId('density-comfortable')).toBeChecked()
})

test('the preview of a row is one line: the author, then the start of the first line, its Markdown drawn', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Marks ${stamp}`
  await createRoom(
    name,
    `📖 **Hermes Commands** \`/start\` ${stamp}\nnot this line`
  )
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  // The first line only, its signs taken off
  await expect(row.getByTestId('room-preview')).toHaveText(
    `📖 Hermes Commands /start ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(row).not.toContainText('not this line')
  // After its author, on the same line, in bold and in the font of code
  expect(
    await browser.evaluate((room: string) => {
      const found = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].find(element => element.textContent?.includes(room))
      const shown = found?.querySelector('[data-testid="room-preview"]')
      const line = shown?.parentElement as HTMLElement | null | undefined
      return {
        author: line?.textContent?.startsWith('bob : ') ?? false,
        lines: line?.innerText.split('\n').length ?? 0,
        bold: [...(shown?.querySelectorAll('span') ?? [])].some(
          span => getComputedStyle(span).fontWeight === '700'
        ),
        code: shown?.querySelector('code')?.textContent ?? null
      }
    }, name)
  ).toEqual({ author: true, lines: 1, bold: true, code: '/start' })
})

test('the preview of a code block is its first line of code, not an empty line', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Fenced ${stamp}`
  await createRoom(name, `\`\`\`\nalpha ${stamp}\nbeta\n\`\`\``)
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(`alpha ${stamp}`, {
    timeout: 30_000
  })
})

test('the preview of a file without a caption is its name, its signs not read as Markdown', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Filed ${stamp}`
  const fileName = `__init__.${stamp}.py`
  const roomId = await createRoom(name, 'Here it comes')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.file',
    body: fileName,
    filename: fileName,
    url: 'mxc://localhost/previewfile',
    info: { mimetype: 'text/x-python', size: 1_200 }
  })
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(fileName, {
    timeout: 30_000
  })
})

test('an encrypted room shows a key beside its name, a clear one none', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const secret = `Sealed ${stamp}`
  const open = `Open ${stamp}`
  await createRoom(secret, 'Hello', [], { encrypted: true })
  await createRoom(open, 'Hello')
  await signIn({ app, browser, screen })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(open)).toBeVisible({ timeout: 30_000 })
  await expect(row(secret)).toBeVisible({ timeout: 30_000 })
  await expect(row(secret).getByTestId('room-encrypted')).toHaveAccessibleName(
    'End-to-end encrypted'
  )
  await expect(row(open).getByTestId('room-encrypted')).toHaveCount(0)
  const box = await row(secret).getByTestId('room-encrypted').boundingBox()
  expect(box?.height).toBeLessThanOrEqual(12)
})
