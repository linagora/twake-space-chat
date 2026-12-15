// A colour says what a badge means (Clément, 2026-11-09, after a preview;
// reverses the « all blue » of D615 for alerts): blue for an unread count
// (a room row, the Chat tab), red for what targets the user (the « @ » of a
// mention, the count of the bell).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the « @ » of a mention and the count of the bell are red, the plain counts blue', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const plain = `Badge plain ${stamp}`
  const mentioned = `Badge mention ${stamp}`
  // Never the name of alice in the plain room: it would count as a mention
  const plainId = await createRoom(plain, `Morning ${stamp}`)
  await bobSays(plainId, `Second ${stamp}`)
  const mentionId = await createRoom(mentioned, `Hi ${stamp}`)
  await bobMentionsAlice(mentionId, `alice, look ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const plainBadge = screen
    .getByTestId('room-row')
    .filter({ hasText: plain })
    .getByTestId('unread-badge')
  const mentionBadge = screen
    .getByTestId('room-row')
    .filter({ hasText: mentioned })
    .getByTestId('unread-badge')
  await expect(plainBadge).toHaveText('2', { timeout: 30_000 })
  await expect(mentionBadge).toHaveText('@', { timeout: 30_000 })

  // The colours as the page draws them: the background of the pill that
  // holds the text, and the theme colours resolved by the same page
  const colours = (): Promise<Record<string, string | null>> =>
    browser.evaluate(
      ([plainName, mentionName]: string[]) => {
        const resolve = (variable: string): string => {
          const probe = document.createElement('span')
          probe.style.backgroundColor = `var(${variable})`
          document.body.appendChild(probe)
          const value = getComputedStyle(probe).backgroundColor
          probe.remove()
          return value
        }
        const pillOf = (badge: Element | null | undefined): string | null => {
          if (!badge) return null
          const pill = [badge, ...badge.querySelectorAll('*')].find(
            part => part.textContent && part.children.length === 0
          )
          return pill ? getComputedStyle(pill).backgroundColor : null
        }
        const rowBadge = (name: string): Element | null | undefined =>
          [...document.querySelectorAll('[data-testid="room-row"]')]
            .find(row => row.textContent?.includes(name))
            ?.querySelector('[data-testid="unread-badge"]')
        // The count of a button of the frame: the picture beside its icon
        const buttonBadge = (id: string): Element | null | undefined =>
          document
            .querySelector(`[data-testid="${id}"]`)
            ?.parentElement?.querySelector('[role="img"]:not(svg)')
        return {
          blue: resolve('--twake-palette-primary-main'),
          red: resolve('--twake-palette-error-main'),
          plain: pillOf(rowBadge(plainName)),
          mention: pillOf(rowBadge(mentionName)),
          chat: pillOf(buttonBadge('nav-chat')),
          bell: pillOf(buttonBadge('nav-activity'))
        }
      },
      [plain, mentioned]
    )

  // The bell and the Chat tab show their counts before they are read
  await expect
    .poll(async () => (await colours()).bell, { timeout: 30_000 })
    .not.toBeNull()
  await expect
    .poll(async () => (await colours()).chat, { timeout: 30_000 })
    .not.toBeNull()

  const drawn = await colours()
  expect(drawn.red).not.toBe(drawn.blue)
  // What targets the user: red
  expect(drawn.mention).toBe(drawn.red)
  expect(drawn.bell).toBe(drawn.red)
  // Unread counts: blue
  expect(drawn.plain).toBe(drawn.blue)
  expect(drawn.chat).toBe(drawn.blue)
})
