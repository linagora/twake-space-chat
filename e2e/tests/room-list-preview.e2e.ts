import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'

import { bobReadsUpToLast, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a row of the list shows who wrote last, what, when, and the ticks of the user', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Preview ${stamp}`
  const fromBob = `Lunch at noon? ${stamp}`
  const roomId = await createRoom(name, fromBob)
  await signIn(fixtures)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(fromBob, {
    timeout: 30_000
  })
  await expect(row).toContainText(/bob/i)
  await expect(row.getByTestId('room-time')).toHaveText(/\d{1,2}:\d{2}/)
  // A message of someone else carries no tick
  await expect(row.getByTestId('read-ticks')).toHaveCount(0)

  await openRoom(fixtures, name)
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

test('a muted room shows a crossed-out speaker beside its name', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Quiet ${stamp}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-muted')).toHaveCount(0)

  await showRoomInfo(fixtures)
  await screen.getByTestId('notifications').click()
  await screen.getByTestId('level-mentions').click()

  await expect(row.getByRole('img', { name: 'Mentions only' })).toBeVisible({
    timeout: 30_000
  })
})

test('the reduced view of the settings shows names and unread counts only, the unread in bold', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Reduced ${stamp}`
  await createRoom(name, `Still here? ${stamp}`)
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toBeVisible({ timeout: 30_000 })

  /** The height of the row and the weight of its name. */
  const measure = (): Promise<{ height: number; weight: string }> =>
    browser.evaluate((room: string) => {
      const found = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].find(element => element.textContent.includes(room))
      const title = found?.querySelector('[data-testid="room-name"]')
      if (!found || !title) throw new Error('no row')
      return {
        height: Math.round(found.getBoundingClientRect().height),
        weight: getComputedStyle(title).fontWeight
      }
    }, name)
  const full = await measure()
  // Bob wrote and the user has not opened the room: bold
  expect(full.weight).toBe('700')

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('toggle-compact').click()
  await expect(screen.getByTestId('toggle-compact')).toBeChecked()
  await screen.getByTestId('rail-discussions').click()

  // One short line: the name and the count, neither time nor last message
  await expect(row.getByTestId('unread-badge')).toBeVisible()
  await expect(row.getByTestId('room-preview')).toHaveCount(0)
  await expect(row.getByTestId('room-time')).toHaveCount(0)
  const reduced = await measure()
  expect(reduced.height).toBeLessThan(full.height)
  expect(reduced.weight).toBe('700')

  // Once read, the name is plain; the choice is kept on this device
  await openRoom(fixtures, name)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  expect((await measure()).weight).toBe('400')
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('toggle-compact')).toBeChecked()
  await screen.getByTestId('toggle-compact').click()
  await expect(screen.getByTestId('toggle-compact')).not.toBeChecked()
})

test('the preview of a row is one line: the author, then the start of the first line, its Markdown drawn', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Marks ${stamp}`
  await createRoom(
    name,
    `📖 **Hermes Commands** \`/start\` ${stamp}\nnot this line`
  )
  await signIn(fixtures)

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
        author: line?.textContent?.startsWith('bob: ') ?? false,
        lines: line?.innerText.split('\n').length ?? 0,
        bold: [...(shown?.querySelectorAll('span') ?? [])].some(
          span => getComputedStyle(span).fontWeight === '700'
        ),
        code: shown?.querySelector('code')?.textContent ?? null
      }
    }, name)
  ).toEqual({ author: true, lines: 1, bold: true, code: '/start' })
})

test('the preview of a code block is its first line of code, not an empty line', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Fenced ${stamp}`
  await createRoom(name, `\`\`\`\nalpha ${stamp}\nbeta\n\`\`\``)
  await signIn(fixtures)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(`alpha ${stamp}`, {
    timeout: 30_000
  })
})
