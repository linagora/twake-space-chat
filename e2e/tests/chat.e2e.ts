import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { afterEach, test, type Browser } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import {
  bobIsTheAssistant,
  openChildProject,
  openRoom,
  reachSsoLogin,
  seeNoAutoSignIn,
  showRoomInfo,
  signIn,
  skipPersonalization
} from './flows'

import {
  bobAnnouncesCommands,
  bobInvitesAlice,
  bobJoinsInvitedRoom,
  bobMentionsAlice,
  bobReads,
  bobReadsLastContent,
  bobSays,
  bobShowsHisEmail,
  bobTypes,
  createRoom,
  createRoomWithOldMessage,
  endAliceSession,
  newAliceDevice
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user signs in through the SSO and sees their conversations', async fixtures => {
  await signIn(fixtures)

  await expect(fixtures.screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(fixtures.screen.getByTestId('room-row').first()).toBeVisible()
  // On a fresh stack this is the first device of the account: closing it
  // while it builds the encryption would leave the account half set up
  await expect(fixtures.screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
})

test('a new device unlocks itself with the key ToM keeps', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The outcome is announced, and no banner asks for the key
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await expect(screen.getByTestId('security-banner')).toBeHidden()
  await expect(screen.getByTestId('keep-recovery-key')).toBeHidden()
})

test('a user reads a conversation, with its thread and its info panel', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await openChildProject(fixtures)

  await expect(screen.getByTestId('timeline')).toContainText(
    'Anyone has the budget file?'
  )
  // The card under the root shows no title: the root is just above it
  const card = screen
    .getByTestId('message')
    .filter({ hasText: 'Release plan for the quantum module' })
    .getByTestId('thread-card')
  await expect(card).toBeVisible()
  await expect(card).not.toContainText('Release plan for the quantum module')
  // The room opens on its conversation alone; its header opens its info,
  // said so to a screen reader, with no « i » button (D75)
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)
  await expect(
    screen.getByRole('button', { name: 'Child project 1' })
  ).toBeVisible()
  expect(
    await fixtures.browser.evaluate(() => {
      const button = document.querySelector('[data-testid="pane-title-button"]')
      const id = button?.getAttribute('aria-describedby') ?? ''
      return document.getElementById(id)?.textContent
    })
  ).toBe('Show room info')
  await showRoomInfo(fixtures)
  // Beside the conversation, which stays (D192)
  await expect(screen.getByTestId('timeline')).toBeVisible()
  await expect(screen.getByTestId('info-panel')).toContainText(
    'Everything about project 1'
  )
  await expect(
    screen
      .getByTestId('info-panel')
      .getByRole('button', { name: 'Hide room info' })
  ).toBeVisible()
  // A line shows only when an identity changed: nothing changed here
  await expect(screen.getByTestId('identity-line')).toHaveCount(0)
  await expect(screen.getByText(/has new security keys/)).toHaveCount(0)
})

test('what shows up now and then arrives with a short motion', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Motion ${stamp}`, 'Reply to me')
  await signIn(fixtures)
  await openRoom(fixtures, `Motion ${stamp}`)

  /** The animation an element plays when it is drawn: its length in seconds. */
  const arrival = (selector: string): Promise<string> =>
    browser.evaluate((query: string) => {
      const element = document.querySelector(query)
      if (!element) throw new Error(`no ${query}`)
      const style = getComputedStyle(element)
      return style.animationName === 'none' ? 'none' : style.animationDuration
    }, selector)

  // The info panel slides in, in place of the conversation (D34)
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  expect(await arrival('[data-testid="info-panel"]')).toBe('0.2s')
  await screen.getByTestId('info-back').click()

  // The arrow takes the place of the mic at the first letter: barely a motion
  await screen.getByTestId('composer-input').fill('x')
  await expect(screen.getByTestId('composer-round-icon')).toBeVisible()
  expect(await arrival('[data-testid="composer-round-icon"]')).toBe('0.1s')
  await screen.getByTestId('composer-input').fill('')
  // The mic comes back the same way
  await expect(screen.getByTestId('composer-voice')).toBeVisible()
  expect(
    await browser.evaluate(() => {
      const icon = document.querySelector(
        '[data-testid="composer-voice"] [data-testid="composer-round-icon"]'
      )
      return icon ? getComputedStyle(icon).animationDuration : 'none'
    })
  ).toBe('0.1s')

  // The banner of a reply, used all day: barely a motion
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Reply to me' })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  expect(await arrival('[data-testid="composer-context"]')).toBe('0.125s')
  // The banner sits inside the field, within its border
  const layout = await browser.evaluate(() => {
    const box = (query: string): DOMRect => {
      const element = document.querySelector(query)
      if (!element) throw new Error(`no ${query}`)
      return element.getBoundingClientRect()
    }
    const banner = box('[data-testid="composer-context"]')
    const field = document
      .querySelector('[data-testid="composer-context"]')
      ?.parentElement?.getBoundingClientRect()
    if (!field) throw new Error('no field')
    return {
      isInside:
        banner.top > field.top &&
        banner.left > field.left &&
        banner.right < field.right,
      // Rounded on every corner (D276)
      isRounded: ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight'].every(
        corner =>
          parseFloat(
            getComputedStyle(
              document.querySelector('[data-testid="composer-context"]') ??
                document.body
            )[`border${corner}Radius` as 'borderTopLeftRadius']
          ) > 0
      )
    }
  })
  expect(layout).toEqual({ isInside: true, isRounded: true })

  // The bar of ticked messages pushes the conversation down: it arrives
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await expect(screen.getByTestId('message-selection-bar')).toBeVisible()
  expect(await arrival('[data-testid="message-selection-bar"]')).toBe('0.15s')
  await screen.getByTestId('bulk-cancel').click()

  // What is used all day does not move: a message, a row of the list
  expect(await arrival('[data-testid="message"]')).toBe('none')
  expect(await arrival('[data-testid="room-row"]')).toBe('none')
})

test('a user sends a message', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const text = `e2e message ${stamp}`
  await createRoom(`Send ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Send ${stamp}`)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('timeline')).toContainText(text)
  // Shown at once, then on the server: no « sending » left, no failure
  const sent = screen.getByTestId('message').filter({ hasText: text })
  await expect(sent.getByTestId('message-sending')).toHaveCount(0)
  await expect(sent.getByTestId('message-failed')).toHaveCount(0)
  // The page measures the send: Enter to the bubble, then to the server
  const [shownMs, sentMs] = await browser.evaluate(() =>
    ['twake-chat:send-shown', 'twake-chat:send-sent'].map(
      name => performance.getEntriesByName(name).at(-1)?.duration ?? -1
    )
  )
  console.log(
    `send: shown ${shownMs.toFixed(0)} ms, sent ${sentMs.toFixed(0)} ms`
  )
  expect(shownMs).toBeGreaterThanOrEqual(0)
  expect(sentMs).toBeGreaterThanOrEqual(shownMs)
  // Messages of today sit under a « Today » divider
  await expect(screen.getByTestId('day-divider').first()).toHaveText('Today')
  // The list says who wrote last in the room, what and when
  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Send ${stamp}` })
  await expect(row.getByTestId('room-preview')).toHaveText(text)
  await expect(row).toContainText('You')
  await expect(row.getByTestId('room-time')).toHaveText(/\d{1,2}:\d{2}/)
})

test('a user writes an emoji by its name after « : »', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Emoji ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Emoji ${stamp}`)
  const input = screen.getByTestId('composer-input')

  // Escape closes the list and keeps the text as typed
  await input.fill('Salut :smi')
  await expect(screen.getByTestId('emoji-suggestions')).toBeVisible()
  await input.press('Escape')
  await expect(screen.getByTestId('emoji-suggestions')).toHaveCount(0)
  await expect(input).toHaveText('Salut :smi')

  // ↓ then Enter picks the second one, in place of the name
  await input.fill(`Salut ${stamp} :smi`)
  const options = screen.getByTestId('emoji-suggestion')
  await expect(options.nth(1)).toContainText(':smile:')
  await input.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  await input.press('Enter')
  await expect(input).toHaveText(`Salut ${stamp} 😄`)
  await expect(screen.getByTestId('emoji-suggestions')).toHaveCount(0)

  await input.press('Enter')
  await expect(
    screen.getByTestId('message').filter({ hasText: `Salut ${stamp} 😄` })
  ).toBeVisible()

  // Every emoji of the picker has its name, not only a short list: the
  // full list loads on the first « : », then a keystroke reads it again
  await input.fill(':clow')
  await input.press('n')
  await expect(options.first()).toContainText(/:clown(_face)?:/)
  await input.press('Enter')
  await expect(input).toHaveText('🤡')
})

test('the tools of the message field sit in one row under the text, in a fixed order', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Field ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Field ${stamp}`)
  await expect(screen.getByTestId('composer-emoji')).toBeVisible()

  // « + », Scribe, « Aa », the smiley, then the microphone while the field
  // is empty, Send once there is text (Slack-like row, need of 2026-11-13)
  const measure = (
    last: 'composer-voice' | 'composer-send'
  ): Promise<{
    below: boolean
    order: boolean
    inside: boolean
    middles: number[]
    sizes: number[]
    bottomGap: number
    height: number
  }> =>
    browser.evaluate(
      ids => {
        const box = (id: string): DOMRect => {
          const element = document.querySelector(`[data-testid="${id}"]`)
          if (!element) throw new Error(`no ${id}`)
          return element.getBoundingClientRect()
        }
        const input = box('composer-input')
        const field = box('composer-field')
        const tools = [
          'composer-attach',
          'scribe-toggle',
          'composer-formatting-toggle',
          'composer-emoji',
          ids[0] as string
        ].map(box)
        const middle = (rect: DOMRect): number =>
          Math.round(rect.top + rect.height / 2)
        return {
          // Every tool under the text, none over it
          below: tools.every(rect => rect.top >= input.bottom - 1),
          // From left to right, the last one at the right edge
          order: tools.every(
            (rect, index) => index === 0 || rect.left >= tools[index - 1]!.right
          ),
          inside: tools.every(
            rect => rect.left >= field.left && rect.right <= field.right
          ),
          middles: tools.map(middle),
          // Small icons: 26 px, never the round 48 px button
          sizes: tools.map(rect => Math.round(rect.height)),
          bottomGap: Math.round(field.bottom - tools[0]!.bottom),
          height: Math.round(field.height)
        }
      },
      [last]
    )

  const empty = await measure('composer-voice')
  expect(empty.below).toBe(true)
  expect(empty.order).toBe(true)
  expect(empty.inside).toBe(true)
  expect(empty.middles).toEqual(empty.middles.map(() => empty.middles[0]))
  expect(Math.max(...empty.sizes)).toBeLessThanOrEqual(32)

  await screen.getByTestId('composer-input').fill('x')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
  const typed = await measure('composer-send')
  expect(typed.below && typed.order && typed.inside).toBe(true)
  expect(typed.middles).toEqual(typed.middles.map(() => typed.middles[0]))
  // The same row, the same height: the swap moves nothing
  expect(typed.height).toBe(empty.height)

  // A long message grows the field upwards: the row stays at the bottom
  await screen.getByTestId('composer-input').fill('one\ntwo\nthree')
  const threeLines = await measure('composer-send')
  expect(threeLines.height).toBeGreaterThan(typed.height)
  expect(threeLines.bottomGap).toBe(typed.bottomGap)
})

test('a long conversation opens at its last message, and a reader at the bottom stays there', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Long ${stamp}`, 'first')
  // Taller than the box a message has while it is off screen
  for (let index = 0; index < 20; index += 1)
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour`)
  await signIn(fixtures)
  await openRoom(fixtures, `Long ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('line 19')

  /** How far the timeline is from its bottom, once it has settled. */
  const fromBottom = async (): Promise<number> => {
    await new Promise(resolve => setTimeout(resolve, 500))
    return browser.evaluate(() => {
      const timeline = document.querySelector('[data-testid="timeline"]')
      if (!timeline) throw new Error('no timeline')
      return Math.round(
        timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight
      )
    })
  }
  expect(await fromBottom()).toBe(0)

  // The composer grows over the timeline: the last message stays in view
  await screen.getByTestId('composer-input').fill('one\ntwo\nthree')
  expect(await fromBottom()).toBe(0)

  // A reader who went up is left where they are
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  expect(await fromBottom()).toBeGreaterThan(200)

  // Back down: the messages that take their height do not push them up again
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  expect(await fromBottom()).toBe(0)

  // Under the last message, its « seen by » included: 8 px of the timeline,
  // then the padding of the composer, nothing more (Clément, 2026-12-02)
  const timelineSpace = await browser.evaluate(() => {
    const last = [
      ...document.querySelectorAll('[data-testid="timeline"] [data-message]')
    ].at(-1)
    const composer = document.querySelector('[data-testid="composer"]')
    const field = document.querySelector('[data-testid="composer-field"]')
    if (!last || !composer || !field) throw new Error('no message or composer')
    // The room left to the tabs of thread windows (an unread thread of
    // another test folds one here, D689) is no part of the band
    const tabs = document.querySelector(
      '[data-testid="timeline"] [data-testid="floating-windows-gap"]'
    )
    return (
      field.getBoundingClientRect().top -
      last.getBoundingClientRect().bottom -
      parseFloat(getComputedStyle(composer).paddingTop) -
      (tabs?.getBoundingClientRect().height ?? 0)
    )
  })
  expect(timelineSpace).toBeLessThanOrEqual(9)
  // The last message never touches the composer
  expect(timelineSpace).toBeGreaterThanOrEqual(7)
})

test('a new message shows to a reader at the bottom; one who went up is told how many came', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Follow ${stamp}`, 'first')
  for (let index = 0; index < 20; index += 1)
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour`)
  await signIn(fixtures)
  await openRoom(fixtures, `Follow ${stamp}`)
  const timeline = screen.getByTestId('timeline')
  await expect(timeline).toContainText('line 19')

  const fromBottom = async (): Promise<number> => {
    await new Promise(resolve => setTimeout(resolve, 500))
    return browser.evaluate(() => {
      const element = document.querySelector('[data-testid="timeline"]')
      if (!element) throw new Error('no timeline')
      return Math.round(
        element.scrollHeight - element.scrollTop - element.clientHeight
      )
    })
  }
  const scrollTo = (fromEnd: number): Promise<void> =>
    browser.evaluate(px => {
      const element = document.querySelector('[data-testid="timeline"]')
      if (element)
        element.scrollTop = element.scrollHeight - element.clientHeight - px
    }, fromEnd)
  const jump = screen.getByTestId('jump-to-latest')

  // At the bottom: the message of someone else and one of the user show whole
  await bobSays(roomId, `arrived\ntwo\nthree\nfour`)
  await expect(timeline).toContainText('arrived')
  expect(await fromBottom()).toBe(0)
  const input = screen.getByTestId('composer-input')
  await input.fill(`sent ${stamp}`)
  await input.press('Enter')
  await expect(timeline).toContainText(`sent ${stamp}`)
  expect(await fromBottom()).toBe(0)
  await expect(jump).toHaveCount(0)

  // A little way up, reading: a new message leaves the reader there
  await scrollTo(60)
  expect(await fromBottom()).toBe(60)
  // Away from the bottom, the way back shows before any new message
  await expect(jump).toHaveAccessibleName('Jump to latest')
  // No count yet: no « 0 » in the page, not even hidden
  expect(
    await browser.evaluate(
      () =>
        document
          .querySelector('[data-testid="jump-to-latest"]')
          ?.closest('.MuiBadge-root')?.textContent
    )
  ).toBe('')
  // A filled round button, bottom right: it sits over the messages
  expect(
    await browser.evaluate(() => {
      const pill = document.querySelector('[data-testid="jump-to-latest"]')
      return pill ? getComputedStyle(pill).backgroundColor : 'none'
    })
  ).toMatch(/^rgb\(/)
  await bobSays(roomId, 'while reading')
  await expect(timeline).toContainText('while reading')
  const stayed = await fromBottom()
  expect(stayed).toBeGreaterThan(60)
  await expect(jump).toBeVisible()
  await expect(jump).toHaveAccessibleName(
    'Jump to latest, 1 new message, go down to it'
  )

  // Further up: the count grows, the reader stays
  await scrollTo(1500)
  await bobSays(roomId, 'while away')
  await expect(timeline).toContainText('while away')
  expect(await fromBottom()).toBeGreaterThan(1500)
  await expect(jump).toHaveAccessibleName(
    'Jump to latest, 2 new messages, go down to them'
  )

  // The button goes down to them, and goes away
  await jump.click()
  expect(await fromBottom()).toBe(0)
  await expect(jump).toHaveCount(0)
})

test('an unknown « / » command is refused and its text stays to be corrected', async fixtures => {
  const { screen } = fixtures
  const name = `Command ${String(Date.now())}`
  await createRoom(name, 'first')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')

  await input.fill('/foo bar')
  await input.press('Enter')
  await expect(screen.getByRole('alert')).toContainText(
    'This command does not exist'
  )
  await expect(input).toHaveText('/foo bar')

  // Corrected with a second « / »: it goes out
  await input.fill('//foo bar')
  await input.press('Enter')
  await expect(screen.getByTestId('timeline')).toContainText('/foo bar')
})

test(
  'the conversation reads like a chat, judged by an agent',
  // The agent needs an OpenRouter key (e2e/.env, or a CI secret)
  {
    skip: process.env.OPENROUTER_API_KEY
      ? false
      : 'OPENROUTER_API_KEY is not set'
  },
  async fixtures => {
    const { screen, agent } = fixtures
    await signIn(fixtures)
    await openChildProject(fixtures)
    await expect(screen.getByTestId('timeline')).toContainText(
      'Anyone has the budget file?'
    )
    // Out of a call, the room list stays: no button puts it away
    await expect(screen.getByTestId('fold-list')).toHaveCount(0)
    await agent.assert(
      'The screen shows a chat conversation named "Child project 1": messages in bubbles with a thread preview card under one message that says how many messages the thread has, a text field to write a message at the bottom, and a header above the messages with the name of the room and its number of members.'
    )
  }
)

test('a user opens a thread from its card and replies in it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const reply = `thread reply ${stamp}`
  await createRoom(`Thread ${stamp}`, 'Release plan for the quantum module', [
    'Thanks, shipping Friday'
  ])
  await signIn(fixtures)
  await openRoom(fixtures, `Thread ${stamp}`)

  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Release plan for the quantum module')
  await expect(panel).toContainText('Thanks, shipping Friday')

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)

  // React to the reply and correct it, inside the panel
  const mine = panel.getByTestId('message').filter({ hasText: reply })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).click()
  await expect(mine.getByTestId('reaction')).toContainText('👍')
  // One pill: the emoji alone for one person (no « 1 »), no face; the names
  // show on hover
  await expect(mine.getByTestId('reactions')).toHaveText(/^\s*👍\s*$/)
  await expect(mine.getByTestId('reaction-avatars')).toHaveCount(0)
  await mine.getByTestId('reactions').hover()
  await expect(screen.getByRole('tooltip')).toBeVisible({ timeout: 2_000 })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await panel.getByTestId('composer-input').fill(`${reply} (fixed)`)
  await panel.getByTestId('composer-send').click()
  await expect(mine).toContainText(`${reply} (fixed)`)
  await expect(mine).toContainText('(edited)')

  // The edit is never shown as a message of its own, nor on the thread card
  await expect(screen.getByTestId('timeline').first()).not.toContainText(
    `* ${reply}`
  )
})

test('a user replies to, reacts to, edits and deletes their message', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const original = `typo ${stamp}`
  const fixed = `fixed ${stamp}`
  const answer = `answer ${stamp}`
  await createRoom(`Actions ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Actions ${stamp}`)
  await screen.getByTestId('composer-input').fill(original)
  await screen.getByTestId('composer-send').click()
  // The reply sent later quotes it: keep it out
  const mine = screen.getByTestId('message').filter({
    hasText: new RegExp(`(typo|fixed) ${stamp}(?![\\s\\S]*answer)`)
  })
  await expect(mine).toContainText(original)

  // React, then take the reaction back
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).click()
  await expect(mine.getByTestId('reaction')).toContainText('👍')
  await mine.getByTestId('reaction').click()
  await expect(mine.getByTestId('reaction')).toBeHidden()

  // Edit: the text is replaced, marked as edited, not sent twice
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  await screen.getByTestId('composer-input').fill(fixed)
  await screen.getByTestId('composer-send').click()
  await expect(mine).toContainText(fixed)
  await expect(mine).toContainText('(edited)')
  await expect(screen.getByTestId('timeline')).not.toContainText(original)

  // Reply: the answer quotes the message
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await screen.getByTestId('composer-input').fill(answer)
  await screen.getByTestId('composer-send').click()
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toContainText(fixed)
  // Reply design B: the arrow, the quoted author in bold and the quoted text
  // stand on one line above the bubble, outside it, and the bubble laid over
  // the ghost hides no quoted word; « Reply to » is there for screen readers,
  // clipped to one pixel, and says the author once
  await expect(reply.getByTestId('message-quote')).toContainText(
    /Reply to\s+alice/i
  )
  await expect(reply.getByTestId('message-bubble')).not.toContainText(fixed)
  expect(
    await browser.evaluate((text: string) => {
      const quote = [
        ...document.querySelectorAll('[data-testid="message-quote"]')
      ].find(node => node.textContent?.includes(text))
      const message = quote?.closest('[data-testid="message"]')
      const bubble = message?.querySelector('[data-testid="message-bubble"]')
      if (!quote || !bubble) return null
      // The text node that says it, its box and the box drawn around it
      const find = (
        wanted: string,
        isDrawn = false
      ): { glyphs: DOMRect; box: DOMRect; weight: string } | null => {
        const walker = document.createTreeWalker(quote, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = (node.textContent ?? '').indexOf(wanted)
          if (start < 0 || !node.parentElement) continue
          // The caption copy is clipped to one pixel: not the drawn name
          if (
            isDrawn &&
            node.parentElement.closest('[aria-hidden="true"]') === null
          )
            continue
          const range = document.createRange()
          range.setStart(node, start)
          range.setEnd(node, start + wanted.length)
          return {
            glyphs: range.getBoundingClientRect(),
            box: node.parentElement.getBoundingClientRect(),
            weight: getComputedStyle(node.parentElement).fontWeight
          }
        }
        return null
      }
      const words = find(text)?.glyphs
      const arrow = find('\u21A9')?.glyphs
      const caption = find('Reply to')?.box
      const name = find('alice', true)
      if (!words || !arrow || !caption || !name) return null
      const top = bubble.getBoundingClientRect().top
      return {
        isOutside: !bubble.contains(quote),
        startsAbove: quote.getBoundingClientRect().top < top,
        // A pixel of rounding
        wordsClear: words.bottom <= top + 1,
        arrowOnTheLeft: arrow.right <= words.left + 1,
        // The author between the arrow and the words, on their line, bold
        nameBetween:
          arrow.right <= name.glyphs.left + 1 &&
          name.glyphs.right <= words.left + 1,
        nameSameLine:
          name.glyphs.top < words.bottom && words.top < name.glyphs.bottom,
        nameBold: Number(name.weight) >= 600,
        sameLine: arrow.top < words.bottom && words.top < arrow.bottom,
        captionUnseen: caption.width <= 1 && caption.height <= 1
      }
    }, fixed)
  ).toEqual({
    isOutside: true,
    startsAbove: true,
    wordsClear: true,
    arrowOnTheLeft: true,
    nameBetween: true,
    nameSameLine: true,
    nameBold: true,
    sameLine: true,
    captionUnseen: true
  })
  // A click on the quote goes to the message answered
  await reply.getByTestId('message-quote').click()
  await expect(mine).toHaveAttribute('data-highlighted', 'true')

  // Delete, after a confirmation
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
  await expect(mine).toHaveCount(0)
  // A line keeps its place in the conversation
  await expect(screen.getByTestId('notice-deleted')).toContainText(
    'Message deleted'
  )
})

test('a user sends an image with a caption, sees it in the timeline and opens it large', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Image ${stamp}`, 'Show me the photo')
  await signIn(fixtures)
  await openRoom(fixtures, `Image ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)

  // Nothing leaves before the user sends it from the composer, with a caption if they like
  const tile = screen.getByTestId('composer-attachment')
  await expect(tile).toContainText('photo.png')
  await expect(tile.getByRole('img')).toBeVisible()
  await expectNoAxeViolations(browser)
  await screen.getByTestId('composer-input').fill('Our new office')
  await screen.getByTestId('composer-send').click()

  // Shown at its own size (64 × 48), decoded from the bytes of the server
  const image = screen.getByTestId('image-preview').getByRole('img')
  await expect(image).toBeVisible({ timeout: 30_000 })
  await expect(image).toHaveAttribute('alt', 'Our new office')
  await expect(screen.getByTestId('message').last()).toContainText(
    'Our new office'
  )

  // A click shows it large; downloading is a choice made there
  await screen.getByTestId('image-preview').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(
    viewer.getByRole('img', { name: 'Our new office' })
  ).toBeVisible()
  await expect(viewer.getByLabel('Download photo.png')).toBeVisible()
  // Full screen (D227): its paper covers the whole viewport
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const r = document
          .querySelector('[data-testid="image-viewer"] [role="dialog"]')
          ?.getBoundingClientRect()
        return (
          r !== undefined &&
          r.left === 0 &&
          r.top === 0 &&
          r.width === window.innerWidth &&
          r.height === window.innerHeight
        )
      })
    )
    .toBe(true)
  // The picture is whole and centred in the space under the header, and
  // the viewer is dark in either scheme (#576)
  expect(
    await browser.evaluate(() => {
      const viewerRoot = document.querySelector('[data-testid="image-viewer"]')
      const img = viewerRoot?.querySelector('img')?.getBoundingClientRect()
      const area = viewerRoot
        ?.querySelector('img')
        ?.parentElement?.getBoundingClientRect()
      if (!viewerRoot || !img || !area) return null
      const center = (a: number, b: number) => Math.round(a + b / 2)
      return {
        theme: viewerRoot.getAttribute('data-theme'),
        isInside:
          img.top >= area.top &&
          img.bottom <= area.bottom &&
          img.left >= area.left &&
          img.right <= area.right,
        isCentred:
          Math.abs(
            center(img.left, img.width) - center(area.left, area.width)
          ) <= 1 &&
          Math.abs(
            center(img.top, img.height) - center(area.top, area.height)
          ) <= 1
      }
    })
  ).toEqual({ theme: 'dark', isInside: true, isCentred: true })
  await expectNoAxeViolations(browser)
  await viewer.getByLabel('Close').click()
  await expect(viewer).toBeHidden()
})

test('a user sends a video, sees its tile with its length, and plays it in the viewer', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Video ${stamp}`, 'Show me the clip')
  await signIn(fixtures)
  await openRoom(fixtures, `Video ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/clip.mp4', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()

  // A tile: its length read by the sender from the file (1.2 s), a play
  // button, and no player in the message: being in view never starts it
  // (D366, reverses D227)
  const preview = screen.getByTestId('video-preview')
  await expect(preview.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await expect(preview.getByTestId('video-duration')).toHaveText('0:01')
  expect(
    await browser.evaluate(
      () =>
        document.querySelectorAll('[data-testid="video-preview"] video').length
    )
  ).toBe(0)
  // The upload is over: the progress bar is gone
  await expect(screen.getByTestId('upload-progress')).toBeHidden()

  // Played in the viewer, at its own size (64 × 48), decoded from the bytes
  // of the server, its sound on, not looping
  await preview.getByTestId('video-play').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const v = document.querySelector('[data-testid="image-viewer"] video')
          return v instanceof HTMLVideoElement && v.readyState >= 1
            ? [v.videoWidth, v.videoHeight, v.muted, v.loop, v.controls]
            : null
        }),
      { timeout: 30_000 }
    )
    .toEqual([64, 48, false, false, true])
  await viewer.getByLabel('Close').click()
  await expect(viewer).toBeHidden()

  // Its tile in the media of the room shows its first frame, not a blank
  await showRoomInfo(fixtures)
  await screen.getByTestId('info-tab-media').click()
  await expect(screen.getByRole('button', { name: 'clip.mp4' })).toBeVisible()
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLVideoElement>(
              '[data-testid="media-tile"] video'
            )?.videoWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
})

test('a video going up shows its first frame and its progress, and stops on cancel (D322)', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Video upload ${stamp}`, 'Show me the clip')
  // The page runs the client, as without a shared worker: the route of the
  // page then holds its upload (the runner routes the page only)
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn(fixtures)
  await openRoom(fixtures, `Video upload ${stamp}`)
  // The upload hangs until the test lets it go: the bubble stays to be seen.
  // The runner wants every request settled: the held one waits, then goes
  let held = true
  await browser.route('**/_matrix/media/*/upload*', async route => {
    while (held) await new Promise(resolve => setTimeout(resolve, 200))
    await route.continue().catch(() => undefined)
  })
  const file = new URL('../fixtures/clip.mp4', import.meta.url).pathname

  await screen.getByTestId('composer-file').setInputFiles(file)
  await screen.getByTestId('composer-send').click()

  // Shown at once from the file itself: its first frame, under a ring
  const outgoing = screen.getByTestId('outgoing-attachment')
  await expect(outgoing).toHaveAttribute('data-kind', 'video')
  await expect(outgoing.getByLabel('Sending the file…')).toBeVisible()
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>(
            '[data-testid="outgoing-attachment"] video'
          )?.videoWidth ?? 0
      )
    )
    .toBeGreaterThan(0)
  await expectNoAxeViolations(browser)

  // Stopped: the bubble goes and no message is sent
  await outgoing.getByTestId('outgoing-cancel').click()
  await expect(outgoing).toBeHidden()

  // Sent again, freely: the bubble becomes the message
  held = false
  await screen.getByTestId('composer-file').setInputFiles(file)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('video-preview')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(outgoing).toBeHidden()
})

test('a video of the viewer folds into the corner of the page, where it was (D394)', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Video corner ${stamp}`, 'Show me the clip')
  await signIn(fixtures)
  await openRoom(fixtures, `Video corner ${stamp}`)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/clip.mp4', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await screen.getByTestId('video-play').click({ timeout: 30_000 })
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  // Stopped half-way: a position that the loop would not keep by chance
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const v = document.querySelector('[data-testid="image-viewer"] video')
        if (!(v instanceof HTMLVideoElement) || v.readyState < 1) return false
        v.pause()
        v.currentTime = 0.5
        return true
      })
    )
    .toBe(true)

  await viewer.getByTestId('video-viewer-compact').click()

  // The viewer gives way to the corner player, which goes on from 0.5 s
  await expect(viewer).toBeHidden()
  const mini = screen.getByTestId('video-mini')
  await expect(mini).toBeVisible()
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          document.querySelector<HTMLVideoElement>(
            '[data-testid="video-mini"] video'
          )?.currentTime ?? 0
      )
    )
    .toBeGreaterThanOrEqual(0.5)
  const viewport = await browser.evaluate(() => window.innerWidth)
  const corner = await mini.boundingBox()
  expect(corner!.x + corner!.width).toBeGreaterThan(viewport - 40)
  await expectNoAxeViolations(browser)
})

test('a user sees who is typing in the header, in place of the members', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Typing ${stamp}`, 'Are you there?')
  await signIn(fixtures)
  await openRoom(fixtures, `Typing ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Are you there?')
  const subtitle = screen
    .getByTestId('pane-header')
    .filter({ hasText: `Typing ${stamp}` })
    .getByTestId('pane-subtitle')
  await expect(subtitle).toHaveText(/members?/)

  await bobTypes(roomId)

  await expect(subtitle).toHaveText('bob is typing…', { timeout: 30_000 })
  // No band over the composer any more
  await expect(screen.getByTestId('typing-indicator')).toHaveCount(0)
})

test('a user mentions someone picked from the « @ » list', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Mention ${stamp}`, 'Who checks the release?')
  await signIn(fixtures)
  await openRoom(fixtures, `Mention ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await expect(input).toHaveText('bob ')
  // The text keeps the picked name: it stays a mention
  await input.fill(`bob can you check ${stamp}`)
  await screen.getByTestId('composer-send').click()

  // The name is a link to the person, as every Matrix client shows a pill
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  // The text may name bob twice (what was picked, what was typed)
  await expect(sent.getByRole('link', { name: 'bob' }).first()).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )
  // A pill, as in Discord (Clément, 2026-11-09): bold, never underlined
  const pill = await browser.evaluate(text => {
    const message = [
      ...document.querySelectorAll('[data-testid="message"]')
    ].find(each => each.textContent?.includes(text))
    const link = message?.querySelector('a[data-mention]')
    if (!link) return null
    const style = getComputedStyle(link)
    return {
      underline: style.textDecorationLine,
      weight: Number(style.fontWeight)
    }
  }, stamp)
  expect(pill?.underline).toBe('none')
  expect(pill?.weight).toBeGreaterThanOrEqual(600)
})

test('the « @ » list takes a full Matrix id, and a formatted message is named without its Markdown', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Mention id ${stamp}`, 'Who checks the release?')
  await signIn(fixtures)
  await openRoom(fixtures, `Mention id ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.fill('@@bob:localhost')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')

  await input.fill(`**bold ${stamp}** and \`code\``)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(sent).toHaveAttribute(
    'aria-label',
    new RegExp(`, bold ${stamp} and code, `)
  )
})

test('a user sends an image inside a thread', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Thread file ${stamp}`, 'Plan of the week', ['Any mockup?'])
  await signIn(fixtures)
  await openRoom(fixtures, `Thread file ${stamp}`)
  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Any mockup?')

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  // Removed from the thread composer with its cross: nothing is sent
  await panel.getByTestId('composer-file').setInputFiles(photo)
  const tile = panel.getByTestId('composer-attachment')
  await expect(tile).toBeVisible()
  await tile.getByRole('button', { name: 'Remove photo.png' }).click()
  await expect(tile).toBeHidden()
  await expect(panel.getByTestId('upload-progress')).toHaveCount(0)

  await panel.getByTestId('composer-file').setInputFiles(photo)
  await panel.getByTestId('composer-send').click()

  // In the thread, not in the main timeline
  await expect(panel.getByTestId('image-preview').getByRole('img')).toBeVisible(
    {
      timeout: 30_000
    }
  )
  await expect(
    screen.getByTestId('timeline').first().getByTestId('image-preview')
  ).toHaveCount(0)
  // The progress followed the upload of the thread, and is gone with it
  await expect(panel.getByTestId('upload-progress')).toHaveCount(0)
})

test('a user marks a room unread from the list, and opening it reads it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Unread ${stamp}`, 'Read me later')
  await signIn(fixtures)
  await openRoom(fixtures, `Unread ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Read me later')
  await openChildProject(fixtures)
  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Unread ${stamp}` })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)

  await row.hover()
  await screen
    .getByRole('button', { name: `Options of Unread ${stamp}` })
    .click()
  // The page was reloaded (openChildProject): the row may come from the
  // cached list, before the sync brought its room
  // The menu of a message, below the « … »: the keyboard starts on its first item
  await expect(screen.getByTestId('mark-unread')).toBeFocused()
  await screen.getByTestId('mark-unread').click()
  // A dot, no number (Clément, 2026-11-09)
  await expect(row.getByTestId('unread-dot')).toBeVisible()

  await row.click()
  await expect(row.getByTestId('unread-dot')).toHaveCount(0)
})

test('a user sees where the new messages start, after reading them', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`New ${stamp}`, 'First news', ['ignored in a thread'])
  await signIn(fixtures)
  await openRoom(fixtures, `New ${stamp}`)

  const divider = screen.getByTestId('new-messages')
  await expect(divider).toContainText('New messages')
  await expect(divider).toHaveAttribute('role', 'separator')
  // Still there once the room is read: it marks what was new at opening
  const row = screen.getByTestId('room-row').filter({ hasText: `New ${stamp}` })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
  await expect(divider).toBeVisible()
})

test('a user copies the link of a message', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Link ${stamp}`, 'Keep this one')
  await signIn(fixtures)
  await openRoom(fixtures, `Link ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Keep this one' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-copy-link').click()

  // Copied, or shown to copy by hand where the clipboard is refused
  await expect(screen.getByTestId('message-notice')).toContainText(
    /Link copied|\/rooms\/!.+\?event=/
  )
})

test('a user copies the text of a message', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Copy ${stamp}`, 'Words to keep')
  await signIn(fixtures)
  await openRoom(fixtures, `Copy ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Words to keep' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-copy').click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('message-notice')).toContainText(
    /Message copied|refused to copy/
  )
})

test('a matrix.to link to a message opens it here, not on matrix.to', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const targetId = await createRoom(`Target ${stamp}`, 'Start')
  const eventId = await bobSays(targetId, `the target ${stamp}`)
  const fromId = await createRoom(`From ${stamp}`, 'Look')
  // As other Matrix clients write it, sent as plain text
  await bobSays(
    fromId,
    `see https://matrix.to/#/${encodeURIComponent(targetId)}/${encodeURIComponent(eventId)}`
  )
  await signIn(fixtures)
  await openRoom(fixtures, `From ${stamp}`)

  await screen
    .getByTestId('message')
    .getByRole('link', { name: /matrix\.to/ })
    .click()

  const target = screen
    .getByTestId('message')
    .filter({ hasText: `the target ${stamp}` })
  await expect(target).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
})

test('a copied link of Twake Chat to a message opens it in place (D157)', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const targetId = await createRoom(`Target ${stamp}`, 'Start')
  const eventId = await bobSays(targetId, `the target ${stamp}`)
  const fromId = await createRoom(`From ${stamp}`, 'Look')
  await signIn(fixtures)
  // As copyMessageLink writes it, sent as plain text
  const origin = await browser.evaluate(() => window.location.origin)
  await bobSays(
    fromId,
    `see ${origin}/rooms/${encodeURIComponent(targetId)}?event=${encodeURIComponent(eventId)}`
  )
  await openRoom(fixtures, `From ${stamp}`)

  await screen
    .getByTestId('message')
    .getByRole('link', { name: /\/rooms\// })
    .click()

  const target = screen
    .getByTestId('message')
    .filter({ hasText: `the target ${stamp}` })
  await expect(target).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
  // A press on another message ends the highlight
  await screen.getByTestId('message').filter({ hasText: 'Start' }).click()
  await expect(target).not.toHaveAttribute('data-highlighted', 'true')
})

test('a user picks emojis to react and to write', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Emoji ${stamp}`, 'Party tonight')
  await signIn(fixtures)
  await openRoom(fixtures, `Emoji ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Party tonight' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('more-reactions').click()
  await screen.getByRole('button', { name: 'React with 🎉' }).click()
  await expect(message.getByTestId('reaction')).toContainText('🎉')

  // In the composer, with the keyboard: the arrows move, Enter inserts
  const input = screen.getByTestId('composer-input')
  await input.fill('Yes ')
  await screen.getByTestId('composer-emoji').click()
  await screen.getByRole('button', { name: 'Insert 😀' }).press('ArrowRight')
  await screen.getByRole('button', { name: 'Insert 😃' }).press('Enter')
  await expect(input).toHaveText('Yes 😃')
})

test('a user finds an emoji by its name in the full picker', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Emoji search ${stamp}`, 'Search tonight')
  await signIn(fixtures)
  await openRoom(fixtures, `Emoji search ${stamp}`)

  const input = screen.getByTestId('composer-input')
  // The set is held back: the picker is measured before it loads
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route('**/*emojibase*', async route => {
    await held
    return route.continue()
  })
  await screen.getByTestId('composer-emoji').click()
  // Its height, and how far it runs past the bottom of the window
  const picker = (): Promise<{ height: number; below: number }> =>
    browser.evaluate(() => {
      const element = document.querySelector<HTMLElement>(
        '[data-testid="emoji-picker"]'
      )
      if (!element) throw new Error('no picker')
      return {
        height: element.offsetHeight,
        below: Math.round(
          element.getBoundingClientRect().bottom - window.innerHeight
        )
      }
    })
  await expect(screen.getByTestId('emoji-picker')).toBeVisible()
  const opened = await picker()
  release()
  // The full set, not 64 emojis
  await expect(screen.getByTestId('emoji').nth(500)).toBeAttached({
    timeout: 15_000
  })
  // The popover is placed once: the picker keeps the height it opened with
  // and stays inside the window once the set is loaded
  const loaded = await picker()
  expect(loaded.height).toBe(opened.height)
  expect(loaded.below).toBeLessThanOrEqual(0)
  const search = screen.getByTestId('emoji-search').getByRole('textbox')
  await search.fill('croissant')
  await expect(screen.getByRole('button', { name: 'Insert 🥐' })).toBeVisible()
  // Down from the field enters the results; Enter inserts the first
  await search.press('ArrowDown')
  await screen.getByRole('button', { name: 'Insert 🥐' }).press('Enter')
  await expect(input).toHaveText('🥐')

  await screen.getByTestId('composer-emoji').click()
  await screen.getByTestId('emoji-search').getByRole('textbox').fill('qqqzzz')
  await expect(screen.getByTestId('emoji-empty')).toBeVisible()
})

// D534: the picker is fetched on idle; its first opening in a page a few
// seconds old puts the focus in its search field, as the next ones do
test('the first opening of the emoji picker, once the page is a few seconds old, has the focus in its search field', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Emoji focus ${stamp}`, 'Focus tonight')
  await signIn(fixtures)
  await openRoom(fixtures, `Emoji focus ${stamp}`)
  // The idle prefetch runs at 5 s at the latest
  await browser.evaluate(
    () => new Promise(resolve => setTimeout(resolve, 7000))
  )

  await screen.getByTestId('composer-emoji').click()

  await expect(
    screen.getByTestId('emoji-search').getByRole('textbox')
  ).toBeFocused()
})

test('a user picks a bot command from the « / » menu, as in Telegram', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Bot ${stamp}`, 'Ask me anything')
  // D27: the commands of a bot are offered to its owner only
  await bobIsTheAssistant(fixtures)
  // A room created before the bot announced its commands still offers them
  await bobAnnouncesCommands(roomId, [
    { syntax: 'help', description: 'What I can do' },
    { syntax: 'leave {days} {reason...}', description: 'Ask for days off' }
  ])
  await signIn(fixtures)
  await openRoom(fixtures, `Bot ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Ask me anything')
  // Bob announces commands: he is a bot, and the timeline says so
  await expect(
    screen.getByTestId('message').filter({ hasText: 'Ask me anything' })
  ).toContainText('Bot')
  // One read of the members serves the info panel, the profile and the
  // « @ » list: the profile of Bob knows he is a bot
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toContainText('2 members')
  await screen.getByTestId('info-back').click()
  await screen
    .getByTestId('message')
    .filter({ hasText: 'Ask me anything' })
    .getByTestId('message-author')
    .first()
    .click()
  await expect(
    screen.getByTestId('profile-panel').getByTestId('bot-badge').first()
  ).toContainText('Bot')

  const input = screen.getByTestId('composer-input')
  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.fill('/le')
  await expect(screen.getByTestId('command-suggestion')).toContainText(
    'Ask for days off'
  )
  await input.press('Enter')
  await expect(input).toHaveText('/leave ')
  await input.fill(`/leave 2 dentist ${stamp}`)
  await screen.getByTestId('composer-send').click()

  // Sent with the « ! » bots listen to, and named for the bot (MSC4332)
  await expect(screen.getByTestId('timeline')).toContainText(
    `!leave 2 dentist ${stamp}`
  )
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      body: `!leave 2 dentist ${stamp}`,
      'org.matrix.msc4332.command': {
        syntax: 'leave {days} {reason...}',
        arguments: { days: '2', 'reason...': ['dentist', stamp] }
      }
    })
})

test('a user picks a command of the creator of the platform from the « / » menu', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Creator ${stamp}`
  const roomId = await createRoom(name, 'Type « / » to see what I do')
  // Bob announces commands as the creator does (twake-harness)
  await bobAnnouncesCommands(roomId, [
    { syntax: 'newbot', description: 'create your assistant' },
    { syntax: 'delete', description: 'delete your assistant' }
  ])
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // A bot, neither the assistant of alice nor the creator: none of his
  // commands is offered (D27)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'to see what I do' })
  ).toContainText('Bot')
  const input = screen.getByTestId('composer-input')
  await input.fill('/de')
  await expect(screen.getByTestId('command-suggestion')).toHaveCount(0)

  // Named the creator in the environment of the app, he gets them (D151)
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        "window.HOMESERVER_URL = 'http://127.0.0.1:8008'",
        "window.ASSISTANT_CREATOR_USER_ID = '@bob:localhost'"
      ].join('\n')
    })
  )
  await app.open('/')
  await openRoom(fixtures, name)
  await input.fill('/de')
  await expect(screen.getByTestId('command-suggestion')).toContainText(
    'delete your assistant'
  )
  await input.press('Enter')
  await expect(input).toHaveText('/delete ')
  await screen.getByTestId('composer-send').click()

  // Sent with the « ! » the creator listens to, and named for it (MSC4332):
  // not refused as a command nobody knows
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      body: '!delete',
      'org.matrix.msc4332.command': { syntax: 'delete' }
    })
})

test('a user mentions someone in a thread', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Thread mention ${stamp}`, 'Release notes', ['Draft ready'])
  await signIn(fixtures)
  await openRoom(fixtures, `Thread mention ${stamp}`)
  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  const input = panel.getByTestId('composer-input')

  await input.fill('@bo')
  await expect(panel.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await input.fill(`bob thanks ${stamp}`)
  await panel.getByTestId('composer-send').click()

  const sent = panel.getByTestId('message').filter({ hasText: stamp })
  await expect(sent.getByRole('link', { name: 'bob' })).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )
})

test('a new user creates a space and a channel, invites a contact found through ToM, and they talk', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // A space
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-space').click()
  await screen.getByTestId('create-name').fill(`Space ${stamp}`)
  await screen.getByTestId('create-submit').click()
  // It comes with a first channel named like the space, on its card, which
  // opens from there
  const landing = screen.getByTestId('space-landing')
  const general = landing
    .getByTestId('space-channel')
    .filter({ hasText: `Space ${stamp}` })
  await expect(general).toBeVisible({ timeout: 30_000 })
  await general.click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Space ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  // The space and its first channel share a name, so two rows match: the
  // space comes first, its channels under it (D2b)
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(`Space ${stamp}`, { exact: true }) })
    .first()
    .click({ timeout: 30_000 })
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toBeVisible({
    timeout: 30_000
  })

  // A channel inside it
  await screen.getByTestId('space-create-channel').click()
  await screen.getByTestId('create-name').fill(`Chan ${stamp}`)
  await screen.getByTestId('create-submit').click()
  // The channel opens on its conversation; its info, from its header
  await expect(
    screen.getByRole('heading', { level: 1, name: `Chan ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toContainText(`Chan ${stamp}`)

  // Bob, found among the contacts of ToM, checked in « Add members »
  await screen.getByTestId('invite-member').click()
  // The contacts are listed with their names before anything is typed
  await expect(screen.getByTestId('add-member-option').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByPlaceholder('Search contacts').fill('bob')
  const option = screen
    .getByTestId('add-member-option')
    .filter({ hasText: 'bob' })
    .first()
  await expect(option).toBeVisible({ timeout: 30_000 })
  await option.click()
  await screen.getByTestId('add-members-submit').click()
  await expect(
    screen.getByTestId('member').filter({ hasText: 'bob' })
  ).toContainText('Invited', { timeout: 30_000 })
  const roomId = await bobJoinsInvitedRoom(`Chan ${stamp}`)
  await screen.getByTestId('info-back').click()

  await bobSays(roomId, `hi from bob ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText(
    `hi from bob ${stamp}`,
    { timeout: 30_000 }
  )
  await screen.getByTestId('composer-input').fill(`hello bob ${stamp}`)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('timeline')).toContainText(
    `hello bob ${stamp}`,
    { timeout: 30_000 }
  )
  // A channel is in the clear (D17): its history reads for whoever joins
  // later, and Meet can work in its calls
  await expect
    .poll(async () => await bobReads(roomId), { timeout: 30_000 })
    .toContain(`hello bob ${stamp}`)
})

test('a room a user is invited to is joined at once, and they can leave it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await bobInvitesAlice(`Invite ${stamp}`)
  await signIn(fixtures)

  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Invite ${stamp}` })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite')).toHaveCount(0)
  await row.click()
  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-panel')).toContainText(
    `Invite ${stamp}`,
    {
      timeout: 30_000
    }
  )
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Invite ${stamp}` })
  ).toBeVisible()

  await screen.getByTestId('leave-room').click()
  await screen.getByTestId('confirm').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Invite ${stamp}` })
  ).toHaveCount(0, { timeout: 30_000 })
})

test('a session ended on the server sends the user back to sign in, saying why', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await endAliceSession(await browserDeviceId(fixtures.browser))

  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 60_000 })
  await expect(screen.getByRole('alert')).toContainText('session has ended')
})

test('a user opens the profile of an author, mentions them and writes to them', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Profile ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail()
  await signIn(fixtures)
  await openRoom(fixtures, `Profile ${stamp}`)

  await screen
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText('@bob:localhost')
  // In a group, his role (read only)
  await expect(panel).toContainText('Role')
  // The head of the panel: its title and a way to close it
  await expect(panel.getByRole('heading', { name: 'bob' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Close' })).toBeVisible()

  // The tiles of a person: Message / Video / Search, no « More » on the
  // profile of a member (D646, updates D355)
  await expect(panel.getByTestId('profile-search')).toBeVisible()
  await expect(panel.getByTestId('profile-search')).toHaveText('Search')
  await expect(panel.getByTestId('profile-message')).toHaveText('Message')
  await expect(panel.getByTestId('profile-more')).toHaveCount(0)

  // A new e-mail to bob, in Twake Mail (or the mail app of the device), in
  // another tab: the address ToM knows
  await fixtures.browser.evaluate(() => {
    window.open = (url?: string | URL) => {
      document.body.dataset.opened = String(url)
      return null
    }
  })
  // From the e-mail row of the card
  await panel.getByTestId('profile-email-send').click({ timeout: 30_000 })
  expect(
    await fixtures.browser.evaluate(() => document.body.dataset.opened)
  ).toMatch(/mailto(:|%3A)bob(@|%40)twake\.test/)

  // Search opens the direct conversation with bob (reused when there is
  // one; « Message » opens it too, status.e2e) on its search
  await panel.getByTestId('profile-search').click()
  await expect(screen.getByTestId('profile-panel')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-search')).toBeVisible()

  // In that direct conversation, his profile still has its tiles
  const directUrl = (await fixtures.browser.url()).split('?')[0]
  await fixtures.browser.goto(`${directUrl}?user=%40bob%3Alocalhost`)
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-video')
  ).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-more')
  ).toHaveCount(0)
  // but none to write to him nor to mention him: that is the room (D197)
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-message')
  ).toHaveCount(0)
  // and no role: two people, nothing to tell (D355)
  await expect(screen.getByTestId('profile-panel')).not.toContainText('Role')
  await expect(screen.getByTestId('profile-mention')).toHaveCount(0)
  // The e-mail row has its own « Send an e-mail » button, at the right under
  // the address
  const sendEmail = screen.getByTestId('profile-email-send')
  await expect(sendEmail).toBeVisible()
  const sendBox = await sendEmail.boundingBox()
  const panelBox = await screen.getByTestId('profile-panel').boundingBox()
  expect((sendBox?.x ?? 0) + (sendBox?.width ?? 0)).toBeGreaterThan(
    (panelBox?.x ?? 0) + (panelBox?.width ?? 0) / 2
  )
  // There, Search opens the search of that room in place of the profile
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-search')
    .click()
  await expect(screen.getByTestId('profile-panel')).toHaveCount(0)
  await expect(screen.getByTestId('room-search')).toBeVisible()
  // The video call starts from the header, left of the search (D197)
  const start = screen.getByTestId('start-call')
  await expect(start).toBeVisible({ timeout: 30_000 })
  const call = await start.boundingBox()
  const search = await screen.getByTestId('header-search').boundingBox()
  expect(call?.x).toBeLessThan(search?.x ?? 0)

  // The info of the direct conversation writes to him too
  await fixtures.browser.goto(directUrl)
  await showRoomInfo(fixtures)
  await screen.getByTestId('info-panel').getByTestId('profile-more').click()
  await expect(screen.getByTestId('profile-email')).toBeVisible({
    timeout: 30_000
  })
})

test('the profile of a person shows the e-mail they shared since it was last opened', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Shared later ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail('private')
  await signIn(fixtures)
  await openRoom(fixtures, `Shared later ${stamp}`)
  const open = screen.getByRole('button', { name: 'View the profile of bob' })
  await open.first().click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText('@bob:localhost')
  await expect(panel.getByTestId('profile-email')).toHaveCount(0)

  await bobShowsHisEmail()
  // Closed for good before it opens again: it reads the person again then
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await open.first().click()
  // The card shows it once ToM answers
  await expect(screen.getByTestId('copy-email')).toBeVisible({
    timeout: 30_000
  })
  // Its row then offers to write (no « More » menu, D646)
  await expect(panel.getByTestId('profile-email-send')).toBeVisible({
    timeout: 30_000
  })
})

test('a user sees their devices, this one verified, and which can be verified', async fixtures => {
  const { screen } = fixtures
  const deviceId = await newAliceDevice()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  const list = screen.getByTestId('device-list')
  await expect(list).toContainText('This device')
  await expect(list.getByTestId('device').first()).toContainText('Verified')

  // A client that published no keys cannot be verified: no false promise
  const script = list.getByTestId('device').filter({ hasText: deviceId })
  await expect(script).toContainText("Can't read encrypted messages")
  await expect(script.getByTestId('device-verify')).toHaveCount(0)
})

// #881: a room in the clear asks the server, which holds the whole history
test('a user finds at once, in a room in the clear, a message the device has not read', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  // Further back than the first page: the device never loads it
  await createRoomWithOldMessage(`Server search ${stamp}`, `owner ${stamp}`, 80)
  await signIn(fixtures)
  await openRoom(fixtures, `Server search ${stamp}`)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('owner')
  await panel.getByTestId('room-search').press('Enter')

  // Found by the search itself, without « Search older »
  await expect(panel.getByTestId('search-results')).toContainText(
    `owner ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(panel.getByTestId('search-empty')).toHaveCount(0)
  await expectNoAxeViolations(fixtures.browser)
})

// An encrypted room never leaves the device (D21): only « Search older » finds it
test('a user searches older messages when the history was only partly read', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoomWithOldMessage(`Old search ${stamp}`, `owner ${stamp}`, 80, {
    encrypted: true
  })
  await signIn(fixtures)
  await openRoom(fixtures, `Old search ${stamp}`)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('owner')
  await panel.getByTestId('room-search').press('Enter')
  // Nothing yet, and it says the history was not all read
  await expect(panel.getByTestId('search-empty')).toBeVisible({
    timeout: 30_000
  })
  await expect(panel.getByTestId('search-incomplete')).toBeVisible()
  await panel.getByTestId('search-older').click()
  await expect(panel.getByTestId('search-results')).toContainText(
    `owner ${stamp}`,
    { timeout: 60_000 }
  )
  await expectNoAxeViolations(fixtures.browser)
})

test('a user searches a conversation with filters', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Search ${stamp}`, 'Who wants coffee?')
  await signIn(fixtures)
  await openRoom(fixtures, `Search ${stamp}`)
  // The search of the header opens the info panel of the room on its search
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  // The panel is the search: its field has the focus
  await expect(panel.getByTestId('room-search')).toBeFocused({
    timeout: 30_000
  })

  // Only the field at first; Enter searches, without reloading the page
  await expect(panel.getByTestId('search-author')).toHaveCount(0)
  // A mark on the page: a reload would wipe it
  await fixtures.browser.evaluate(() => {
    document.body.dataset.stayed = 'yes'
  })
  await panel.getByTestId('room-search').fill('COFFEE')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-results')).toContainText(
    'Who wants coffee?'
  )
  expect(
    await fixtures.browser.evaluate(() => document.body.dataset.stayed)
  ).toBe('yes')

  await expect
    .poll(async () => (await fixtures.browser.url()).includes('event='))
    .toBe(true)

  // New words: the list of the former ones goes at once (#694)
  await panel.getByTestId('room-search').fill('COFFEEE')
  await expect(panel.getByTestId('search-results')).toHaveCount(0)
  await panel.getByTestId('room-search').fill('COFFEE')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-results')).toBeVisible()

  // The advanced search is hidden for now
  await expect(panel.getByTestId('search-advanced')).toHaveCount(0)
  // No match: the empty state, and the message found before is not highlighted
  await panel.getByTestId('room-search').fill('zzzzqq')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-empty')).toBeVisible()
  await expect
    .poll(async () => (await fixtures.browser.url()).includes('event='))
    .toBe(false)

  // The index that found it holds the message sealed (D21): the text of no
  // message rests in clear on the device
  const stored = await fixtures.browser.evaluate(async () => {
    const databases = await indexedDB.databases()
    const name = databases
      .map(database => database.name ?? '')
      .find(found => found.startsWith('twake-chat-search:'))
    if (!name) return 'no index'
    const records = await new Promise<unknown[]>((resolve, reject) => {
      const open = indexedDB.open(name)
      open.onerror = () => {
        reject(open.error)
      }
      open.onsuccess = () => {
        const request = open.result
          .transaction('messages')
          .objectStore('messages')
          .getAll()
        request.onsuccess = () => {
          open.result.close()
          resolve(request.result as unknown[])
        }
      }
    })
    return JSON.stringify(records, (_, value: unknown) =>
      value instanceof ArrayBuffer || ArrayBuffer.isView(value)
        ? String.fromCharCode(...new Uint8Array(value as ArrayBuffer))
        : value
    )
  })
  expect(stored).not.toBe('no index')
  expect(stored).toContain('"roomId"')
  expect(stored.toLowerCase()).not.toContain('coffee')
})

test('a link from Twake Space opens the message after the sign-in, far back in the history', async fixtures => {
  const { app, screen } = fixtures
  const alice = credentials.user('alice')
  const stamp = String(Date.now())
  const roomId = await createRoom(`Link ${stamp}`, 'Start of the story')
  const eventId = await bobSays(roomId, `the linked message ${stamp}`)
  // Pushes it out of the first page the sync brings
  for (let index = 0; index < 25; index += 1) {
    await bobSays(roomId, `later ${String(index)}`)
  }

  // As Twake Space does: a link to Chat, from another origin, signed out
  await seeNoAutoSignIn(fixtures)
  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  await skipPersonalization(fixtures)
  await reachSsoLogin(fixtures)
  await screen.getByLabel('Email Address').fill(alice.username)
  await screen.getByLabel('Password').fill(alice.password)
  await screen.getByRole('button', { name: 'Login' }).click()

  const linked = screen
    .getByTestId('message')
    .filter({ hasText: `the linked message ${stamp}` })
  await expect(linked).toBeVisible({ timeout: 30_000 })
  await expect(linked).toHaveAttribute('data-highlighted', 'true')
  // No arrow back to Twake Space: its own frame is the way back
  await expect(screen.getByTestId('back-to-space')).toHaveCount(0)
})

test('after a jump to a linked message, a new message is followed, not the link again', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Jump ${stamp}`, 'Start of the story')
  const eventId = await bobSays(roomId, `the jumped-to message ${stamp}`)
  for (let index = 0; index < 25; index += 1) {
    await bobSays(roomId, `after ${String(index)}`)
  }
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // Whether the message holding this text is on the screen
  const onScreen = (text: string) => () =>
    browser.evaluate((wanted: string) => {
      const message = [
        ...document.querySelectorAll('[data-testid="message"]')
      ].find(element => element.textContent?.includes(wanted))
      if (!message) return false
      const box = message.getBoundingClientRect()
      return box.bottom > 0 && box.top < window.innerHeight
    }, text)

  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  await expect
    .poll(onScreen(`the jumped-to message ${stamp}`), { timeout: 30_000 })
    .toBe(true)

  // The reader goes back down, then bob writes: the view stays at the bottom
  await browser.evaluate(() => {
    const messages = document.querySelectorAll('[data-testid="message"]')
    messages[messages.length - 1]?.scrollIntoView({ block: 'end' })
  })
  await bobSays(roomId, `news ${stamp}`)
  await bobSays(roomId, `more news ${stamp}`)
  await expect
    .poll(onScreen(`more news ${stamp}`), { timeout: 30_000 })
    .toBe(true)
  expect(await onScreen(`the jumped-to message ${stamp}`)()).toBe(false)
})

test('scrolling up the history loads the older messages without a click', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Scroll ${stamp}`, `the first words ${stamp}`)
  // More than the first page the sync brings
  for (let index = 0; index < 40; index += 1) {
    await bobSays(roomId, `scrolled ${String(index)}`)
  }
  await signIn(fixtures)
  await openRoom(fixtures, `Scroll ${stamp}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'scrolled 39' })
  ).toBeVisible({ timeout: 30_000 })

  const first = screen
    .getByTestId('message')
    .filter({ hasText: `the first words ${stamp}` })
  // Each scroll of the wheel to the top reads one page back, never the
  // button: only the reader's own scrolling asks for older messages (D19)
  await screen.getByTestId('timeline').hover()
  for (let page = 0; page < 5 && (await first.count()) === 0; page += 1) {
    await browser.mouse.wheel(0, -100_000)
    await new Promise(resolve => setTimeout(resolve, 1_000))
  }
  await expect(first).toBeAttached()
})

test('a link to a conversation the user is not in explains itself', async fixtures => {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/rooms/!nobody:localhost')

  await expect(screen.getByTestId('room-unavailable')).toBeVisible({
    timeout: 30_000
  })
  // And offers to join
  await expect(
    screen.getByTestId('room-unavailable').getByRole('button')
  ).toBeVisible()
})

test('a room opened during a slow first sync shimmers, never « unavailable »', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Slow sync ${stamp}`, `here soon ${stamp}`)
  // The client in the page (D19): the routes of the page see its sync
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The first sync of the next page load answers after the wait of 4 s
  let isFirst = true
  await browser.route(/simplified_msc3575\/sync/, async route => {
    if (isFirst) {
      isFirst = false
      await new Promise(resolve => setTimeout(resolve, 8_000))
    }
    await route.continue()
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  // The conversation loads as a shimmer of bubbles, not a spinner
  await expect(screen.getByTestId('chat-loading')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('chat-loading')).toHaveAttribute(
    'aria-label',
    'Loading'
  )
  await new Promise(resolve => setTimeout(resolve, 6_000))
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0)
  await expect(
    screen.getByTestId('message').filter({ hasText: `here soon ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0)
})

test('a conversation that never loads says so after 30 s and offers to retry', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`No sync ${stamp}`, `never here ${stamp}`)
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The sync of the next page load never answers
  await browser.route(/simplified_msc3575\/sync/, () => undefined)
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await expect(screen.getByTestId('chat-loading')).toBeVisible({
    timeout: 30_000
  })
  const failed = screen.getByTestId('chat-loading-failed')
  await expect(failed).toBeVisible({ timeout: 45_000 })
  await expect(failed.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0)
})

test('a user chooses what a room and the account tell them', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Quiet ${stamp}`, 'Too many messages here')
  await signIn(fixtures)
  await openRoom(fixtures, `Quiet ${stamp}`)
  await showRoomInfo(fixtures)

  // Video, Search and More share the row (D188); beside the conversation
  // « Message » has nothing to open (D225)
  await expect(screen.getByTestId('info-message')).toHaveCount(0)
  await expect(screen.getByTestId('info-video')).toHaveText('Video')
  await expect(screen.getByTestId('info-search')).toHaveText('Search')
  await expect(screen.getByTestId('info-more')).toHaveText('More')
  const tile = await screen.getByTestId('info-more').boundingBox()
  const panel = await screen.getByTestId('info-panel').boundingBox()
  expect(tile?.width ?? 0).toBeGreaterThan((panel?.width ?? 0) * 0.15)

  // The notification levels are in « More »
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-mentions')).toHaveAttribute(
    'aria-checked',
    'true',
    { timeout: 30_000 }
  )
  await fixtures.browser.keyboard.press('Escape')

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  await screen.getByTestId('groups-mentions').click()
  await expect(screen.getByTestId('groups-mentions')).toBeChecked({
    timeout: 30_000
  })
  await screen.getByTestId('groups-all').click()
  await expect(screen.getByTestId('groups-all')).toBeChecked({
    timeout: 30_000
  })
})

test('opening a muted room reads its grey count', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const muted = `Hushed ${stamp}`
  const other = `Elsewhere ${stamp}`
  const mutedId = await createRoom(muted, `start ${stamp}`)
  await createRoom(other, `other ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, muted)
  await showRoomInfo(fixtures)
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await fixtures.browser.keyboard.press('Escape')

  // Away from it, two messages arrive: a grey count on its row
  await openRoom(fixtures, other)
  await bobSays(mutedId, `one ${stamp}`)
  await bobSays(mutedId, `two ${stamp}`)
  const row = screen.getByTestId('room-row').filter({ hasText: muted })
  await expect(row.getByTestId('unread-badge')).toHaveText('2', {
    timeout: 30_000
  })

  // Opened, it is read: the count goes
  await openRoom(fixtures, muted)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('a user switches the notification sound of this device', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  const sound = screen.getByTestId('notification-sound')
  // isChecked does not wait for the settings page to draw the switch
  await expect(sound).toBeVisible()
  const wasOn = await sound.isChecked()
  await sound.click()

  // Kept on this device: coming back to the settings shows the choice
  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  if (wasOn) {
    await expect(screen.getByTestId('notification-sound')).not.toBeChecked()
  } else {
    await expect(screen.getByTestId('notification-sound')).toBeChecked()
  }
})

test('the notification sound of a new device is on (D240)', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  await expect(screen.getByTestId('notification-sound')).toBeChecked()
})

test('a user finds a mention in the activity view and jumps to it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Activity ${stamp}`, 'Hello')
  await bobMentionsAlice(roomId, `alice, check this ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('nav-activity').click()
  const mention = screen
    .getByTestId('activity-mention')
    .filter({ hasText: stamp })
  await expect(mention).toBeVisible({ timeout: 30_000 })
  await mention.click()

  await expect(screen.getByTestId('timeline')).toContainText(
    `alice, check this ${stamp}`
  )
})

test('in the dark theme, the round composer button has a readable icon (#450)', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = Date.now()
  await createRoom(`Contrast ${stamp}`, 'Hello')
  await signIn(fixtures)
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-dark').click()
  await app.open('/')
  await openRoom(fixtures, `Contrast ${stamp}`)
  await expect(screen.getByTestId('composer-voice')).toBeVisible()

  // Axe does not check icons: contrast of the icon over the button, WCAG
  const ratio = (): Promise<number> =>
    browser.evaluate(() => {
      const button = document.querySelector('[data-testid="composer-voice"]')
      if (!button) return 0
      const style = getComputedStyle(button)
      const channels = (color: string): number[] =>
        (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
      const luminance = (color: string): number => {
        const [r, g, b] = channels(color).map(value => {
          const c = value / 255
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      }
      const [a, b] = [luminance(style.color), luminance(style.backgroundColor)]
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    })
  await expect.poll(ratio).toBeGreaterThanOrEqual(4.5)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-system').click()
})

test('a user switches to the dark theme, kept on reload', async fixtures => {
  const { screen, browser, app } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-dark').click()
  const scheme = (): Promise<string | null> =>
    browser.evaluate(() => document.documentElement.getAttribute('data-theme'))
  await expect.poll(scheme).toBe('dark')

  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect.poll(scheme).toBe('dark')
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-system').click()
})

test('the theme of the common settings applies, and is changed there only', async fixtures => {
  const { screen, browser } = fixtures
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type'
  }
  // The common settings switched on in the well-known (D38), whatever the
  // stack says; ToM gives the theme alice chose there
  const wellKnown = (await (
    await fetch('http://127.0.0.1:8008/.well-known/matrix/client')
  ).json()) as Record<string, Record<string, unknown>>
  await browser.route(
    'http://127.0.0.1:8008/.well-known/matrix/client',
    route =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: {
          ...wellKnown,
          'app.twake.chat': {
            ...wellKnown['app.twake.chat'],
            common_settings: {
              enabled: true,
              application_url: 'http://127.0.0.1:3000/settings/{username}'
            }
          }
        }
      })
  )
  let sharedTheme = 'dark'
  await browser.route(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost',
    route =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: { uid: '@alice:localhost', theme: sharedTheme }
      })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() =>
      browser.evaluate(() =>
        document.documentElement.getAttribute('data-theme')
      )
    )
    .toBe('dark')

  await screen.getByTestId('open-settings').click()
  // The profile heads the settings, with a pencil to the common settings
  await expect(
    screen
      .getByTestId('profile-settings')
      .getByRole('link', { name: 'Edit in Twake settings' })
  ).toHaveAttribute('href', 'http://127.0.0.1:3000/settings/alice')
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('theme-shared')).toBeVisible()
  await expect(screen.getByTestId('theme-dark')).toBeChecked()
  await expect(screen.getByTestId('theme-light')).toBeDisabled()
  await expect(
    screen.getByRole('link', { name: 'Change it in the Twake settings' })
  ).toHaveAttribute('href', 'http://127.0.0.1:3000/settings/alice')

  // Changed in the common settings while Chat stays open (D68): applied
  // once the tab is shown again, without a reload
  sharedTheme = 'light'
  await browser.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  )
  await expect(screen.getByTestId('theme-light')).toBeChecked()
  await expect
    .poll(() =>
      browser.evaluate(() =>
        document.documentElement.getAttribute('data-theme')
      )
    )
    .toBe('light')

  // The next test starts with the theme of the system again
  await browser.unroute('http://127.0.0.1:8008/.well-known/matrix/client')
  await browser.unroute(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost'
  )
  await browser.evaluate(() => {
    localStorage.removeItem('mui-mode')
    localStorage.removeItem('twake-chat.local-theme')
  })
})

test('the language of the common settings applies, and is changed there only', async fixtures => {
  const { screen, browser } = fixtures
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type'
  }
  // The common settings switched on in the well-known (D67); ToM gives the
  // language alice chose there
  const wellKnown = (await (
    await fetch('http://127.0.0.1:8008/.well-known/matrix/client')
  ).json()) as Record<string, Record<string, unknown>>
  await browser.route(
    'http://127.0.0.1:8008/.well-known/matrix/client',
    route =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: {
          ...wellKnown,
          'app.twake.chat': {
            ...wellKnown['app.twake.chat'],
            common_settings: {
              enabled: true,
              application_url: 'http://127.0.0.1:3000/settings/{username}'
            }
          }
        }
      })
  )
  await browser.route(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost',
    route =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: { uid: '@alice:localhost', language: 'fr-FR' }
      })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => browser.evaluate(() => document.documentElement.lang))
    .toBe('fr')

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('language-shared')).toBeVisible()
  await expect(screen.getByTestId('language')).toBeDisabled()
  await expect(
    screen.getByRole('link', { name: 'Le modifier dans les paramètres Twake' })
  ).toHaveAttribute('href', 'http://127.0.0.1:3000/settings/alice')

  // The next test starts in the language of the browser again
  await browser.unroute('http://127.0.0.1:8008/.well-known/matrix/client')
  await browser.unroute(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost'
  )
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.display')
    localStorage.removeItem('twake-chat.local-language')
  })
})

test('a reload keeps the session of the tab, without signing in again', async fixtures => {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await app.open('/')

  // The list kept by the last session shows at once, before the sync answers
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 3_000
  })
  await expect(screen.getByTestId('sign-in')).toBeHidden()
})

/** The device of this browser, kept for the next sign-in. */
function browserDeviceId(browser: Browser): Promise<string> {
  return browser.evaluate(
    () =>
      localStorage.getItem('twake-chat.matrix.device-id:@alice:localhost') ?? ''
  )
}

/**
 * The other device of alice (tests/alice-other-device.mjs), in a process of
 * its own: it asks the device of the browser, and no other, to verify it,
 * then scans the code the browser shows.
 */
function otherAliceDevice(deviceId: string): {
  printed: (line: string) => Promise<void>
  send: (line: string) => void
  stop: () => void
} {
  const device = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('alice-other-device.mjs', import.meta.url)),
      deviceId
    ],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  const lines: string[] = []
  const waiting = new Map<string, () => void>()
  createInterface({ input: device.stdout }).on('line', line => {
    // Its steps, not the logs of its SDK: what it saw, next to a failure
    if (/^(REQUESTED|READY|PHASE|SCANNED|DONE|FAILED)/.test(line)) {
      // eslint-disable-next-line no-console
      console.log(`[other device] ${line}`)
    }
    lines.push(line)
    waiting.get(line)?.()
  })
  return {
    printed: line =>
      new Promise((resolve, reject) => {
        if (lines.includes(line)) {
          resolve()
          return
        }
        waiting.set(line, resolve)
        device.on('exit', code => {
          reject(
            new Error(
              `The other device left with code ${String(code)}: ${lines.join(' | ')}`
            )
          )
        })
      }),
    send: line => {
      device.stdin.write(`${line}\n`)
    },
    stop: () => {
      device.kill('SIGTERM')
    }
  }
}

/**
 * A verified device of alice (tests/alice-verified-device.mjs), in a process
 * of its own; resolves with the first line it prints that starts with
 * `prefix`.
 */
function verifiedAliceDevice(): {
  printed: (prefix: string) => Promise<string>
  stop: () => void
} {
  const device = spawn(
    process.execPath,
    [fileURLToPath(new URL('alice-verified-device.mjs', import.meta.url))],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  const lines: string[] = []
  const waiting = new Map<string, (line: string) => void>()
  createInterface({ input: device.stdout }).on('line', line => {
    if (/^(READY|INCOMING|FAILED)/.test(line)) {
      // eslint-disable-next-line no-console
      console.log(`[verified device] ${line}`)
    }
    lines.push(line)
    waiting.forEach((resolve, prefix) => {
      if (line.startsWith(prefix)) resolve(line)
    })
  })
  return {
    printed: prefix =>
      new Promise((resolve, reject) => {
        const line = lines.find(each => each.startsWith(prefix))
        if (line) {
          resolve(line)
          return
        }
        waiting.set(prefix, resolve)
        device.on('exit', code => {
          reject(
            new Error(
              `The verified device left with code ${String(code)}: ${lines.join(' | ')}`
            )
          )
        })
      }),
    stop: () => {
      device.kill('SIGTERM')
    }
  }
}

test('a new device that asks every other device reaches a verified one', async fixtures => {
  const { screen, browser } = fixtures
  const other = verifiedAliceDevice()
  try {
    await other.printed('READY')
    // ToM keeps no key for this device: it stays unverified (the unlock
    // asks ToM from the page, where the route sees it, not from the worker)
    await browser.route('**/_twake/recoveryWords**', route =>
      route.fulfill({ status: 500, body: '' })
    )
    await signIn(fixtures)
    await screen
      .getByTestId('security-banner')
      .getByRole('button')
      .click({ timeout: 60_000 })
    await screen.getByTestId('verify-with-device').click()

    // Waits for any device, and says what to do if none answers
    await expect(screen.getByTestId('verification-dialog')).toContainText(
      'recovery key',
      { timeout: 30_000 }
    )
    await other.printed('INCOMING')
  } finally {
    other.stop()
  }
})

test('a user verifies their other device by showing it a QR code', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // This device is verified first: the code carries the keys of the account
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })

  const other = otherAliceDevice(await browserDeviceId(browser))
  try {
    await other.printed('REQUESTED')
    await screen.getByTestId('verification-accept').click({ timeout: 30_000 })
    const code = screen.getByTestId('verification-qr')
    await expect(code).toBeVisible({ timeout: 30_000 })
    await expect(code).toHaveAttribute(
      'aria-label',
      'QR code to scan with the other device'
    )

    // The other device scans what the screen shows
    const bytes = await browser.evaluate(() =>
      document
        .querySelector('[data-testid="verification-qr"]')
        ?.getAttribute('data-qr')
    )
    other.send(`QR ${String(bytes)}`)
    await screen.getByTestId('verification-scan-ok').click({ timeout: 30_000 })
    await expect(screen.getByTestId('verification-dialog')).toContainText(
      'Device verified',
      { timeout: 30_000 }
    )
    // A check marks the success, once the encryption confirmed it
    await expect(screen.getByTestId('verification-done')).toBeVisible()
    await other.printed('DONE')
  } finally {
    other.stop()
  }
})

test('a user without a camera is told so when they try to scan the code of the other device', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })

  // The camera path itself (frames → bytes → SDK) is covered by the unit
  // round trip of readQrCode and the integration spec: the headless browser
  // of the suite renders no camera frame (2 × 2 px, whatever the stream)
  const other = otherAliceDevice(await browserDeviceId(browser))
  try {
    await other.printed('REQUESTED')
    await screen.getByTestId('verification-accept').click({ timeout: 30_000 })
    await expect(screen.getByTestId('verification-qr')).toBeVisible({
      timeout: 30_000
    })
    await browser.evaluate(() => {
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: () =>
          Promise.reject(new DOMException('Denied', 'NotAllowedError')),
        configurable: true
      })
      return true
    })

    await screen.getByTestId('verification-scan').click()
    const alert = screen.getByTestId('camera-error')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('The camera is not available')
    // The code of this device is still there: the other device scans it
    const bytes = await browser.evaluate(() =>
      document
        .querySelector('[data-testid="verification-qr"]')
        ?.getAttribute('data-qr')
    )
    other.send(`QR ${String(bytes)}`)
    await screen.getByTestId('verification-scan-ok').click({ timeout: 30_000 })
    await expect(screen.getByTestId('verification-dialog')).toContainText(
      'Device verified',
      { timeout: 30_000 }
    )
    await other.printed('DONE')
  } finally {
    other.stop()
  }
})

test('a fresh visit with no session goes straight to the SSO form, without the welcome page', async fixtures => {
  const { app, screen } = fixtures
  // No flag of a sign-out on purpose, no device: the page does not stop
  await app.open('/')
  await expect(screen.getByLabel('Email Address')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('login')).toHaveCount(0)
  await expect(screen.getByTestId('sign-in')).toHaveCount(0)
})

// D292: the line of a changed identity sits where it appeared (#identity-line)
test('a message that arrives after the « new security keys » line is drawn below it', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const newIdentity = async (): Promise<void> => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [fileURLToPath(new URL('bob-new-identity.mjs', import.meta.url))],
      { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' } }
    )
    expect(stdout.trim().split('\n').at(-1)).toBe('DONE')
  }
  const roomId = await createRoom(`Identity ${stamp}`, `first ${stamp}`, [], {
    encrypted: true
  })
  // Alice learns an identity of bob, then he signs in again: a new one
  await newIdentity()
  await signIn(fixtures)
  await openRoom(fixtures, `Identity ${stamp}`)
  await expect(screen.getByText(`first ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  await newIdentity()
  await expect(screen.getByTestId('identity-line')).toBeVisible({
    timeout: 60_000
  })

  await bobSays(roomId, `after ${stamp}`)
  await expect(screen.getByText(`after ${stamp}`)).toBeVisible({
    timeout: 30_000
  })
  // In reading order: the first message, the line, the new message
  const order = await browser.evaluate((stampValue: string) => {
    const rows = [
      ...document.querySelectorAll('[role="log"] *')
    ] as HTMLElement[]
    const at = (match: (node: HTMLElement) => boolean): number =>
      rows.findIndex(
        node =>
          match(node) &&
          ![...node.children].some(child => match(child as HTMLElement))
      )
    return [
      at(node => node.textContent === `first ${stampValue}`),
      at(node => node.getAttribute('data-testid') === 'identity-line'),
      at(node => node.textContent === `after ${stampValue}`)
    ]
  }, stamp)
  expect(order[0]).toBeGreaterThanOrEqual(0)
  expect(order[0]).toBeLessThan(order[1])
  expect(order[1]).toBeLessThan(order[2])
})
