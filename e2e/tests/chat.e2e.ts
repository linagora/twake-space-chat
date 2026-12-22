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

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user signs in through the SSO and sees their conversations', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })

  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-row').first()).toBeVisible()
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
})

test('a new device unlocks itself with the key ToM keeps', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await expect(screen.getByTestId('security-banner')).toBeHidden()
  await expect(screen.getByTestId('keep-recovery-key')).toBeHidden()
})

test('a user reads a conversation, with its thread and its info panel', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await openChildProject({ app, screen })

  await expect(screen.getByTestId('timeline')).toContainText(
    'Anyone has the budget file?'
  )
  const card = screen
    .getByTestId('message')
    .filter({ hasText: 'Release plan for the quantum module' })
    .getByTestId('thread-card')
  await expect(card).toBeVisible()
  await expect(card).not.toContainText('Release plan for the quantum module')
  await expect(screen.getByTestId('info-panel')).toHaveCount(0)
  await expect(
    screen.getByRole('button', { name: 'Child project 1' })
  ).toBeVisible()
  expect(
    await browser.evaluate(() => {
      const button = document.querySelector('[data-testid="pane-title-button"]')
      const id = button?.getAttribute('aria-describedby') ?? ''
      return document.getElementById(id)?.textContent
    })
  ).toBe('Show room info')
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('timeline')).toBeVisible()
  await expect(screen.getByTestId('info-panel')).toContainText(
    'Everything about project 1'
  )
  await expect(
    screen
      .getByTestId('info-panel')
      .getByRole('button', { name: 'Hide room info' })
  ).toBeVisible()
  await expect(screen.getByTestId('identity-line')).toHaveCount(0)
  await expect(screen.getByText(/has new security keys/)).toHaveCount(0)
})

test('what shows up now and then arrives with a short motion', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Motion ${stamp}`, 'Reply to me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Motion ${stamp}`)

  const arrival = (selector: string): Promise<string> =>
    browser.evaluate((query: string) => {
      const element = document.querySelector(query)
      if (!element) throw new Error(`no ${query}`)
      const style = getComputedStyle(element)
      return style.animationName === 'none' ? 'none' : style.animationDuration
    }, selector)

  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  expect(await arrival('[data-testid="info-panel"]')).toBe('0.2s')
  await screen.getByTestId('info-back').click()

  await screen.getByTestId('composer-input').fill('x')
  await expect(screen.getByTestId('composer-round-icon')).toBeVisible()
  expect(await arrival('[data-testid="composer-round-icon"]')).toBe('0.1s')
  await screen.getByTestId('composer-input').fill('')
  await expect(screen.getByTestId('composer-voice')).toBeVisible()
  expect(
    await browser.evaluate(() => {
      const icon = document.querySelector(
        '[data-testid="composer-voice"] [data-testid="composer-round-icon"]'
      )
      return icon ? getComputedStyle(icon).animationDuration : 'none'
    })
  ).toBe('0.1s')

  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Reply to me' })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  expect(await arrival('[data-testid="composer-context"]')).toBe('0.125s')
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

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await expect(screen.getByTestId('message-selection-bar')).toBeVisible()
  expect(await arrival('[data-testid="message-selection-bar"]')).toBe('0.15s')
  await screen.getByTestId('bulk-cancel').click()

  expect(await arrival('[data-testid="message"]')).toBe('none')
  expect(await arrival('[data-testid="room-row"]')).toBe('none')
})

test('a user sends a message', async ({ app, browser, screen }) => {
  const stamp = String(Date.now())
  const text = `e2e message ${stamp}`
  await createRoom(`Send ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Send ${stamp}`)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('timeline')).toContainText(text)
  const sent = screen.getByTestId('message').filter({ hasText: text })
  await expect(sent.getByTestId('message-sending')).toHaveCount(0)
  await expect(sent.getByTestId('message-failed')).toHaveCount(0)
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
  await expect(screen.getByTestId('day-divider').first()).toHaveText('Today')
  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Send ${stamp}` })
  await expect(row.getByTestId('room-preview')).toHaveText(text)
  await expect(row).toContainText('You')
  await expect(row.getByTestId('room-time')).toHaveText(/\d{1,2}:\d{2}/)
})

test('a user writes an emoji by its name after « : »', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Emoji ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Emoji ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.fill('Salut :smi')
  await expect(screen.getByTestId('emoji-suggestions')).toBeVisible()
  await input.press('Escape')
  await expect(screen.getByTestId('emoji-suggestions')).toHaveCount(0)
  await expect(input).toHaveText('Salut :smi')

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

  await input.fill(':clow')
  await input.press('n')
  await expect(options.first()).toContainText(/:clown(_face)?:/)
  await input.press('Enter')
  await expect(input).toHaveText('🤡')
})

test('the tools of the message field sit in one row under the text, in a fixed order', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Field ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Field ${stamp}`)
  await expect(screen.getByTestId('composer-emoji')).toBeVisible()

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
          below: tools.every(rect => rect.top >= input.bottom - 1),
          order: tools.every(
            (rect, index) => index === 0 || rect.left >= tools[index - 1]!.right
          ),
          inside: tools.every(
            rect => rect.left >= field.left && rect.right <= field.right
          ),
          middles: tools.map(middle),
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
  expect(typed.height).toBe(empty.height)

  await screen.getByTestId('composer-input').fill('one\ntwo\nthree')
  const threeLines = await measure('composer-send')
  expect(threeLines.height).toBeGreaterThan(typed.height)
  expect(threeLines.bottomGap).toBe(typed.bottomGap)
})

test('a long conversation opens at its last message, and a reader at the bottom stays there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Long ${stamp}`, 'first')
  for (let index = 0; index < 20; index += 1)
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Long ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('line 19')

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

  await screen.getByTestId('composer-input').fill('one\ntwo\nthree')
  expect(await fromBottom()).toBe(0)

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  expect(await fromBottom()).toBeGreaterThan(200)

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  expect(await fromBottom()).toBe(0)

  const timelineSpace = await browser.evaluate(() => {
    const last = [
      ...document.querySelectorAll('[data-testid="timeline"] [data-message]')
    ].at(-1)
    const field = document.querySelector('[data-testid="composer-field"]')
    if (!last || !field) throw new Error('no message or composer')
    return (
      field.getBoundingClientRect().top - last.getBoundingClientRect().bottom
    )
  })
  expect(timelineSpace).toBeGreaterThanOrEqual(7)
})

test('a new message shows to a reader at the bottom; one who went up is told how many came', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Follow ${stamp}`, 'first')
  for (let index = 0; index < 20; index += 1)
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Follow ${stamp}`)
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

  await bobSays(roomId, `arrived\ntwo\nthree\nfour`)
  await expect(timeline).toContainText('arrived')
  expect(await fromBottom()).toBe(0)
  const input = screen.getByTestId('composer-input')
  await input.fill(`sent ${stamp}`)
  await input.press('Enter')
  await expect(timeline).toContainText(`sent ${stamp}`)
  expect(await fromBottom()).toBe(0)
  await expect(jump).toHaveCount(0)

  await scrollTo(60)
  expect(await fromBottom()).toBe(60)
  await expect(jump).toHaveAccessibleName('Jump to latest')
  expect(
    await browser.evaluate(
      () =>
        document
          .querySelector('[data-testid="jump-to-latest"]')
          ?.closest('.MuiBadge-root')?.textContent
    )
  ).toBe('')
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
    'Jump to latest, Jump to 1 new message'
  )

  await scrollTo(1500)
  await bobSays(roomId, 'while away')
  await expect(timeline).toContainText('while away')
  expect(await fromBottom()).toBeGreaterThan(1500)
  await expect(jump).toHaveAccessibleName(
    'Jump to latest, Jump to 2 new messages'
  )

  await jump.click()
  expect(await fromBottom()).toBe(0)
  await expect(jump).toHaveCount(0)
})

test('an unknown « / » command is refused and its text stays to be corrected', async ({
  app,
  browser,
  screen
}) => {
  const name = `Command ${String(Date.now())}`
  await createRoom(name, 'first')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')

  await input.fill('/foo bar')
  await input.press('Enter')
  await expect(screen.getByRole('alert')).toContainText(
    'This command does not exist'
  )
  await expect(input).toHaveText('/foo bar')

  await input.fill('//foo bar')
  await input.press('Enter')
  await expect(screen.getByTestId('timeline')).toContainText('/foo bar')
})

test(
  'the conversation reads like a chat, judged by an agent',
  {
    skip: process.env.OPENROUTER_API_KEY
      ? false
      : 'OPENROUTER_API_KEY is not set'
  },
  async ({ agent, app, browser, screen }) => {
    await signIn({ app, browser, screen })
    await openChildProject({ app, screen })
    await expect(screen.getByTestId('timeline')).toContainText(
      'Anyone has the budget file?'
    )
    await expect(screen.getByTestId('fold-list')).toHaveCount(0)
    await agent.assert(
      'The screen shows a chat conversation named "Child project 1": messages in bubbles with a thread preview card under one message that says how many messages the thread has, a text field to write a message at the bottom, and a header above the messages with the name of the room and its number of members.'
    )
  }
)

test('a user opens a thread from its card and replies in it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const reply = `thread reply ${stamp}`
  await createRoom(`Thread ${stamp}`, 'Release plan for the quantum module', [
    'Thanks, shipping Friday'
  ])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Thread ${stamp}`)

  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Release plan for the quantum module')
  await expect(panel).toContainText('Thanks, shipping Friday')

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)

  const mine = panel.getByTestId('message').filter({ hasText: reply })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).click()
  await expect(mine.getByTestId('reaction')).toContainText('👍')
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

  await expect(screen.getByTestId('timeline').first()).not.toContainText(
    `* ${reply}`
  )
})

test('a user replies to, reacts to, edits and deletes their message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const original = `typo ${stamp}`
  const fixed = `fixed ${stamp}`
  const answer = `answer ${stamp}`
  await createRoom(`Actions ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Actions ${stamp}`)
  await screen.getByTestId('composer-input').fill(original)
  await screen.getByTestId('composer-send').click()
  const mine = screen.getByTestId('message').filter({
    hasText: new RegExp(`(typo|fixed) ${stamp}(?![\\s\\S]*answer)`)
  })
  await expect(mine).toContainText(original)

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByRole('button', { name: /👍/ }).click()
  await expect(mine.getByTestId('reaction')).toContainText('👍')
  await mine.getByTestId('reaction').click()
  await expect(mine.getByTestId('reaction')).toBeHidden()

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  await screen.getByTestId('composer-input').fill(fixed)
  await screen.getByTestId('composer-send').click()
  await expect(mine).toContainText(fixed)
  await expect(mine).toContainText('(edited)')
  await expect(screen.getByTestId('timeline')).not.toContainText(original)

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-reply').click()
  await screen.getByTestId('composer-input').fill(answer)
  await screen.getByTestId('composer-send').click()
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toContainText(fixed)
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
      const find = (
        wanted: string,
        isDrawn = false
      ): { glyphs: DOMRect; box: DOMRect; weight: string } | null => {
        const walker = document.createTreeWalker(quote, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const start = (node.textContent ?? '').indexOf(wanted)
          if (start < 0 || !node.parentElement) continue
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
        wordsClear: words.bottom <= top + 1,
        arrowOnTheLeft: arrow.right <= words.left + 1,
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
  await reply.getByTestId('message-quote').click()
  await expect(mine).toHaveAttribute('data-highlighted', 'true')

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
  await expect(mine).toHaveCount(0)
  await expect(screen.getByTestId('notice-deleted')).toContainText(
    'Message deleted'
  )
})

test('a user sends an image with a caption, sees it in the timeline and opens it large', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Image ${stamp}`, 'Show me the photo')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Image ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)

  const tile = screen.getByTestId('composer-attachment')
  await expect(tile).toContainText('photo.png')
  await expect(tile.getByRole('img')).toBeVisible()
  await expectNoAxeViolations(browser)
  await screen.getByTestId('composer-input').fill('Our new office')
  await screen.getByTestId('composer-send').click()

  const image = screen.getByTestId('image-preview').getByRole('img')
  await expect(image).toBeVisible({ timeout: 30_000 })
  await expect(image).toHaveAttribute('alt', 'Our new office')
  await expect(screen.getByTestId('message').last()).toContainText(
    'Our new office'
  )

  await screen.getByTestId('image-preview').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(
    viewer.getByRole('img', { name: 'Our new office' })
  ).toBeVisible()
  await expect(viewer.getByLabel('Download photo.png')).toBeVisible()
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

test('a user sends a video, sees its tile with its length, and plays it in the viewer', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Video ${stamp}`, 'Show me the clip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Video ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/clip.mp4', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()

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
  await expect(screen.getByTestId('upload-progress')).toBeHidden()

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

  await showRoomInfo({ screen })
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

test('a video going up shows its first frame and its progress, and stops on cancel (D322)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Video upload ${stamp}`, 'Show me the clip')
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Video upload ${stamp}`)
  let held = true
  await browser.route('**/_matrix/media/*/upload*', async route => {
    while (held) await new Promise(resolve => setTimeout(resolve, 200))
    await route.continue().catch(() => undefined)
  })
  const file = new URL('../fixtures/clip.mp4', import.meta.url).pathname

  await screen.getByTestId('composer-file').setInputFiles(file)
  await screen.getByTestId('composer-send').click()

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

  await outgoing.getByTestId('outgoing-cancel').click()
  await expect(outgoing).toBeHidden()

  held = false
  await screen.getByTestId('composer-file').setInputFiles(file)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('video-preview')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(outgoing).toBeHidden()
})

test('a video of the viewer folds into the corner of the page, where it was (D394)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Video corner ${stamp}`, 'Show me the clip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Video corner ${stamp}`)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/clip.mp4', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await screen.getByTestId('video-play').click({ timeout: 30_000 })
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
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

test('a user sees who is typing in the header, in place of the members', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Typing ${stamp}`, 'Are you there?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Typing ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Are you there?')
  const subtitle = screen
    .getByTestId('pane-header')
    .filter({ hasText: `Typing ${stamp}` })
    .getByTestId('pane-subtitle')
  await expect(subtitle).toHaveText(/members?/)

  await bobTypes(roomId)

  await expect(subtitle).toHaveText('bob is typing…', { timeout: 30_000 })
  await expect(screen.getByTestId('typing-indicator')).toHaveCount(0)
})

test('a user mentions someone picked from the « @ » list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Mention ${stamp}`, 'Who checks the release?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mention ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await expect(input).toHaveText('bob ')
  await input.fill(`bob can you check ${stamp}`)
  await screen.getByTestId('composer-send').click()

  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(sent.getByRole('link', { name: 'bob' }).first()).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )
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

test('the « @ » list takes a full Matrix id, and a formatted message is named without its Markdown', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Mention id ${stamp}`, 'Who checks the release?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mention id ${stamp}`)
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

test('a user sends an image inside a thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Thread file ${stamp}`, 'Plan of the week', ['Any mockup?'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Thread file ${stamp}`)
  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Any mockup?')

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await panel.getByTestId('composer-file').setInputFiles(photo)
  const tile = panel.getByTestId('composer-attachment')
  await expect(tile).toBeVisible()
  await tile.getByRole('button', { name: 'Remove photo.png' }).click()
  await expect(tile).toBeHidden()
  await expect(panel.getByTestId('upload-progress')).toHaveCount(0)

  await panel.getByTestId('composer-file').setInputFiles(photo)
  await panel.getByTestId('composer-send').click()

  await expect(panel.getByTestId('image-preview').getByRole('img')).toBeVisible(
    {
      timeout: 30_000
    }
  )
  await expect(
    screen.getByTestId('timeline').first().getByTestId('image-preview')
  ).toHaveCount(0)
  await expect(panel.getByTestId('upload-progress')).toHaveCount(0)
})

test('a user marks a room unread from the list, and opening it reads it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Unread ${stamp}`, 'Read me later')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Unread ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Read me later')
  await openChildProject({ app, screen })
  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Unread ${stamp}` })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)

  await row.hover()
  await screen
    .getByRole('button', { name: `Options for Unread ${stamp}` })
    .click()
  await expect(screen.getByTestId('mark-unread')).toBeFocused()
  await screen.getByTestId('mark-unread').click()
  await expect(row.getByTestId('unread-dot')).toBeVisible()

  await row.click()
  await expect(row.getByTestId('unread-dot')).toHaveCount(0)
})

test('a user sees where the new messages start, after reading them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`New ${stamp}`, 'First news', ['ignored in a thread'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `New ${stamp}`)

  const divider = screen.getByTestId('new-messages')
  await expect(divider).toContainText('New messages')
  await expect(divider).toHaveAttribute('role', 'separator')
  const row = screen.getByTestId('room-row').filter({ hasText: `New ${stamp}` })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
  await expect(divider).toBeVisible()
})

test('a user copies the link of a message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Link ${stamp}`, 'Keep this one')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Link ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Keep this one' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-copy-link').click()

  await expect(screen.getByTestId('message-notice')).toContainText(
    /Link copied|\/rooms\/!.+\?event=/
  )
})

test('a user copies the text of a message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Copy ${stamp}`, 'Words to keep')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Copy ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Words to keep' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-copy').click()

  await expect(screen.getByTestId('message-notice')).toContainText(
    /Message copied|refused to copy/
  )
})

test('a matrix.to link to a message opens it here, not on matrix.to', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const targetId = await createRoom(`Target ${stamp}`, 'Start')
  const eventId = await bobSays(targetId, `the target ${stamp}`)
  const fromId = await createRoom(`From ${stamp}`, 'Look')
  await bobSays(
    fromId,
    `see https://matrix.to/#/${encodeURIComponent(targetId)}/${encodeURIComponent(eventId)}`
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `From ${stamp}`)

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

test('a copied link of Twake Chat to a message opens it in place (D157)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const targetId = await createRoom(`Target ${stamp}`, 'Start')
  const eventId = await bobSays(targetId, `the target ${stamp}`)
  const fromId = await createRoom(`From ${stamp}`, 'Look')
  await signIn({ app, browser, screen })
  const origin = await browser.evaluate(() => window.location.origin)
  await bobSays(
    fromId,
    `see ${origin}/rooms/${encodeURIComponent(targetId)}?event=${encodeURIComponent(eventId)}`
  )
  await openRoom({ screen }, `From ${stamp}`)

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
  await screen.getByTestId('message').filter({ hasText: 'Start' }).click()
  await expect(target).not.toHaveAttribute('data-highlighted', 'true')
})

test('a user picks emojis to react and to write', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Emoji ${stamp}`, 'Party tonight')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Emoji ${stamp}`)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Party tonight' })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('more-reactions').click()
  await screen.getByRole('button', { name: 'React with 🎉' }).click()
  await expect(message.getByTestId('reaction')).toContainText('🎉')

  const input = screen.getByTestId('composer-input')
  await input.fill('Yes ')
  await screen.getByTestId('composer-emoji').click()
  await screen.getByRole('button', { name: 'Insert 😀' }).press('ArrowRight')
  await screen.getByRole('button', { name: 'Insert 😃' }).press('Enter')
  await expect(input).toHaveText('Yes 😃')
})

test('a user finds an emoji by its name in the full picker', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Emoji search ${stamp}`, 'Search tonight')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Emoji search ${stamp}`)

  const input = screen.getByTestId('composer-input')
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route('**/*emojibase*', async route => {
    await held
    return route.continue()
  })
  await screen.getByTestId('composer-emoji').click()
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
  await expect(screen.getByTestId('emoji').nth(500)).toBeAttached({
    timeout: 15_000
  })
  const loaded = await picker()
  expect(loaded.height).toBe(opened.height)
  expect(loaded.below).toBeLessThanOrEqual(0)
  const search = screen.getByTestId('emoji-search').getByRole('textbox')
  await search.fill('croissant')
  await expect(screen.getByRole('button', { name: 'Insert 🥐' })).toBeVisible()
  await search.press('ArrowDown')
  await screen.getByRole('button', { name: 'Insert 🥐' }).press('Enter')
  await expect(input).toHaveText('🥐')

  await screen.getByTestId('composer-emoji').click()
  await screen.getByTestId('emoji-search').getByRole('textbox').fill('qqqzzz')
  await expect(screen.getByTestId('emoji-empty')).toBeVisible()
})

test('the first opening of the emoji picker, once the page is a few seconds old, has the focus in its search field', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Emoji focus ${stamp}`, 'Focus tonight')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Emoji focus ${stamp}`)
  await browser.evaluate(
    () => new Promise(resolve => setTimeout(resolve, 7000))
  )

  await screen.getByTestId('composer-emoji').click()

  await expect(
    screen.getByTestId('emoji-search').getByRole('textbox')
  ).toBeFocused()
})

test('a user picks a bot command from the « / » menu, as in Telegram', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Bot ${stamp}`, 'Ask me anything')
  await bobIsTheAssistant({ app, browser, screen })
  await bobAnnouncesCommands(roomId, [
    { syntax: 'help', description: 'What I can do' },
    { syntax: 'leave {days} {reason...}', description: 'Ask for days off' }
  ])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Bot ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('Ask me anything')
  await expect(
    screen.getByTestId('message').filter({ hasText: 'Ask me anything' })
  ).toContainText('Bot')
  await showRoomInfo({ screen })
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

test('a user picks a command of the creator of the platform from the « / » menu', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Creator ${stamp}`
  const roomId = await createRoom(name, 'Type « / » to see what I do')
  await bobAnnouncesCommands(roomId, [
    { syntax: 'newbot', description: 'create your assistant' },
    { syntax: 'delete', description: 'delete your assistant' }
  ])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(
    screen.getByTestId('message').filter({ hasText: 'to see what I do' })
  ).toContainText('Bot')
  const input = screen.getByTestId('composer-input')
  await input.fill('/de')
  await expect(screen.getByTestId('command-suggestion')).toHaveCount(0)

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
  await openRoom({ screen }, name)
  await input.fill('/de')
  await expect(screen.getByTestId('command-suggestion')).toContainText(
    'delete your assistant'
  )
  await input.press('Enter')
  await expect(input).toHaveText('/delete ')
  await screen.getByTestId('composer-send').click()

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      body: '!delete',
      'org.matrix.msc4332.command': { syntax: 'delete' }
    })
})

test('a user mentions someone in a thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Thread mention ${stamp}`, 'Release notes', ['Draft ready'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Thread mention ${stamp}`)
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

test('a new user creates a space and a channel, invites a contact found through ToM, and they talk', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-space').click()
  await screen.getByTestId('create-name').fill(`Space ${stamp}`)
  await screen.getByTestId('create-submit').click()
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
  await screen
    .getByTestId('room-row')
    .filter({ has: screen.getByText(`Space ${stamp}`, { exact: true }) })
    .first()
    .click({ timeout: 30_000 })
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('space-create-channel').click()
  await screen.getByTestId('create-name').fill(`Chan ${stamp}`)
  await screen.getByTestId('create-submit').click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Chan ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toContainText(`Chan ${stamp}`)

  await screen.getByTestId('invite-member').click()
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
  await expect
    .poll(async () => await bobReads(roomId), { timeout: 30_000 })
    .toContain(`hello bob ${stamp}`)
})

test('a room a user is invited to is joined at once, and they can leave it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await bobInvitesAlice(`Invite ${stamp}`)
  await signIn({ app, browser, screen })

  const row = screen
    .getByTestId('room-row')
    .filter({ hasText: `Invite ${stamp}` })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('invite')).toHaveCount(0)
  await row.click()
  await showRoomInfo({ screen })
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

test('a session ended on the server sends the user back to sign in, saying why', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await endAliceSession(await browserDeviceId(browser))

  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 60_000 })
  await expect(screen.getByRole('alert')).toContainText('session has ended')
})

test('a user opens the profile of an author, mentions them and writes to them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Profile ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail()
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Profile ${stamp}`)

  await screen
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText('@bob:localhost')
  await expect(panel).toContainText('Role')
  await expect(panel.getByRole('heading', { name: 'bob' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Close' })).toBeVisible()

  await expect(panel.getByTestId('profile-search')).toBeVisible()
  await expect(panel.getByTestId('profile-search')).toHaveText('Search')
  await expect(panel.getByTestId('profile-message')).toHaveText('Message')
  await expect(panel.getByTestId('profile-more')).toHaveCount(0)

  await browser.evaluate(() => {
    window.open = (url?: string | URL) => {
      document.body.dataset.opened = String(url)
      return null
    }
  })
  await panel.getByTestId('profile-email-send').click({ timeout: 30_000 })
  expect(await browser.evaluate(() => document.body.dataset.opened)).toMatch(
    /mailto(:|%3A)bob(@|%40)twake\.test/
  )

  await panel.getByTestId('profile-search').click()
  await expect(screen.getByTestId('profile-panel')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-search')).toBeVisible()

  const directUrl = (await browser.url()).split('?')[0]
  await browser.goto(`${directUrl}?user=%40bob%3Alocalhost`)
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-video')
  ).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-more')
  ).toHaveCount(0)
  await expect(
    screen.getByTestId('profile-panel').getByTestId('profile-message')
  ).toHaveCount(0)
  await expect(screen.getByTestId('profile-panel')).not.toContainText('Role')
  await expect(screen.getByTestId('profile-mention')).toHaveCount(0)
  const sendEmail = screen.getByTestId('profile-email-send')
  await expect(sendEmail).toBeVisible()
  const sendBox = await sendEmail.boundingBox()
  const panelBox = await screen.getByTestId('profile-panel').boundingBox()
  expect((sendBox?.x ?? 0) + (sendBox?.width ?? 0)).toBeGreaterThan(
    (panelBox?.x ?? 0) + (panelBox?.width ?? 0) / 2
  )
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-search')
    .click()
  await expect(screen.getByTestId('profile-panel')).toHaveCount(0)
  await expect(screen.getByTestId('room-search')).toBeVisible()
  const start = screen.getByTestId('start-call')
  await expect(start).toBeVisible({ timeout: 30_000 })
  const call = await start.boundingBox()
  const search = await screen.getByTestId('header-search').boundingBox()
  expect(call?.x).toBeLessThan(search?.x ?? 0)

  await browser.goto(directUrl)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-panel').getByTestId('profile-more').click()
  await expect(screen.getByTestId('profile-email')).toBeVisible({
    timeout: 30_000
  })
})

test('the profile of a person shows the e-mail they shared since it was last opened', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Shared later ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail('private')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Shared later ${stamp}`)
  const open = screen.getByRole('button', { name: 'View the profile of bob' })
  await open.first().click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText('@bob:localhost')
  await expect(panel.getByTestId('profile-email')).toHaveCount(0)

  await bobShowsHisEmail()
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toHaveCount(0)
  await open.first().click()
  await expect(screen.getByTestId('copy-email')).toBeVisible({
    timeout: 30_000
  })
  await expect(panel.getByTestId('profile-email-send')).toBeVisible({
    timeout: 30_000
  })
})

test('a user sees their devices, this one verified, and which can be verified', async ({
  app,
  browser,
  screen
}) => {
  const deviceId = await newAliceDevice()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  const list = screen.getByTestId('device-list')
  await expect(list).toContainText('This device')
  await expect(list.getByTestId('device').first()).toContainText('Verified')

  const script = list.getByTestId('device').filter({ hasText: deviceId })
  await expect(script).toContainText("Can't read encrypted messages")
  await expect(script.getByTestId('device-verify')).toHaveCount(0)
})

test('a user finds at once, in a room in the clear, a message the device has not read', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoomWithOldMessage(`Server search ${stamp}`, `owner ${stamp}`, 80)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Server search ${stamp}`)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('owner')
  await panel.getByTestId('room-search').press('Enter')

  await expect(panel.getByTestId('search-results')).toContainText(
    `owner ${stamp}`,
    { timeout: 30_000 }
  )
  await expect(panel.getByTestId('search-empty')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

test('a user searches older messages when the history was only partly read', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoomWithOldMessage(`Old search ${stamp}`, `owner ${stamp}`, 80, {
    encrypted: true
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Old search ${stamp}`)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await panel.getByTestId('room-search').fill('owner')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-empty')).toBeVisible({
    timeout: 30_000
  })
  await expect(panel.getByTestId('search-incomplete')).toBeVisible()
  await panel.getByTestId('search-older').click()
  await expect(panel.getByTestId('search-results')).toContainText(
    `owner ${stamp}`,
    { timeout: 60_000 }
  )
  await expectNoAxeViolations(browser)
})

test('a user searches a conversation with filters', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Search ${stamp}`, 'Who wants coffee?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Search ${stamp}`)
  await screen.getByTestId('header-search').click({ timeout: 30_000 })
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('room-search')).toBeFocused({
    timeout: 30_000
  })

  await expect(panel.getByTestId('search-author')).toHaveCount(0)
  await browser.evaluate(() => {
    document.body.dataset.stayed = 'yes'
  })
  await panel.getByTestId('room-search').fill('COFFEE')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-results')).toContainText(
    'Who wants coffee?'
  )
  expect(await browser.evaluate(() => document.body.dataset.stayed)).toBe('yes')

  await expect
    .poll(async () => (await browser.url()).includes('event='))
    .toBe(true)

  await panel.getByTestId('room-search').fill('COFFEEE')
  await expect(panel.getByTestId('search-results')).toHaveCount(0)
  await panel.getByTestId('room-search').fill('COFFEE')
  await panel.getByTestId('room-search').press('Enter')
  await expect(panel.getByTestId('search-results')).toBeVisible()

  await expect(panel.getByTestId('search-advanced')).toHaveCount(0)
  await panel.getByTestId('room-search').fill('zzzzqq')
  await panel.getByTestId('room-search').press('Enter')
  const empty = panel.getByTestId('search-empty')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveText('No results found')
  await expect
    .poll(async () => (await browser.url()).includes('event='))
    .toBe(false)

  const stored = await browser.evaluate(async () => {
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

test('a link from Twake Space opens the message after the sign-in, far back in the history', async ({
  app,
  browser,
  screen
}) => {
  const alice = credentials.user('alice')
  const stamp = String(Date.now())
  const roomId = await createRoom(`Link ${stamp}`, 'Start of the story')
  const eventId = await bobSays(roomId, `the linked message ${stamp}`)
  for (let index = 0; index < 25; index += 1) {
    await bobSays(roomId, `later ${String(index)}`)
  }

  await seeNoAutoSignIn({ browser })
  await app.open(
    `/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(eventId)}`
  )
  await skipPersonalization({ browser })
  await reachSsoLogin({ screen })
  await screen.getByLabel('Email Address').fill(alice.username)
  await screen.getByLabel('Password').fill(alice.password)
  await screen.getByRole('button', { name: 'Login' }).click()

  const linked = screen
    .getByTestId('message')
    .filter({ hasText: `the linked message ${stamp}` })
  await expect(linked).toBeVisible({ timeout: 30_000 })
  await expect(linked).toHaveAttribute('data-highlighted', 'true')
  await expect(screen.getByTestId('back-to-space')).toHaveCount(0)
})

test('after a jump to a linked message, a new message is followed, not the link again', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Jump ${stamp}`, 'Start of the story')
  const eventId = await bobSays(roomId, `the jumped-to message ${stamp}`)
  for (let index = 0; index < 25; index += 1) {
    await bobSays(roomId, `after ${String(index)}`)
  }
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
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

test('scrolling up the history loads the older messages without a click', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Scroll ${stamp}`, `the first words ${stamp}`)
  for (let index = 0; index < 40; index += 1) {
    await bobSays(roomId, `scrolled ${String(index)}`)
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Scroll ${stamp}`)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'scrolled 39' })
  ).toBeVisible({ timeout: 30_000 })

  const first = screen
    .getByTestId('message')
    .filter({ hasText: `the first words ${stamp}` })
  await screen.getByTestId('timeline').hover()
  for (let page = 0; page < 5 && (await first.count()) === 0; page += 1) {
    await browser.mouse.wheel(0, -100_000)
    await new Promise(resolve => setTimeout(resolve, 1_000))
  }
  await expect(first).toBeAttached()
})

test('a link to a conversation the user is not in explains itself', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/rooms/!nobody:localhost')

  await expect(screen.getByTestId('room-unavailable')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('room-unavailable').getByRole('button')
  ).toBeVisible()
})

test('a room opened during a slow first sync shimmers, never « unavailable »', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Slow sync ${stamp}`, `here soon ${stamp}`)
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  let isFirst = true
  await browser.route(/simplified_msc3575\/sync/, async route => {
    if (isFirst) {
      isFirst = false
      await new Promise(resolve => setTimeout(resolve, 8_000))
    }
    await route.continue()
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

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

test('a conversation that never loads says so after 30 s and offers to retry', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`No sync ${stamp}`, `never here ${stamp}`)
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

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

test('a user chooses what a room and the account tell them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Quiet ${stamp}`, 'Too many messages here')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Quiet ${stamp}`)
  await showRoomInfo({ screen })

  await expect(screen.getByTestId('info-message')).toHaveCount(0)
  await expect(screen.getByTestId('info-video')).toHaveText('Video')
  await expect(screen.getByTestId('info-search')).toHaveText('Search')
  await expect(screen.getByTestId('info-more')).toHaveText('More')
  const tile = await screen.getByTestId('info-more').boundingBox()
  const panel = await screen.getByTestId('info-panel').boundingBox()
  expect(tile?.width ?? 0).toBeGreaterThan((panel?.width ?? 0) * 0.15)

  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('level-mentions')).toHaveAttribute(
    'aria-checked',
    'true',
    { timeout: 30_000 }
  )
  await browser.keyboard.press('Escape')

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

test('opening a muted room reads its grey count', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const muted = `Hushed ${stamp}`
  const other = `Elsewhere ${stamp}`
  const mutedId = await createRoom(muted, `start ${stamp}`)
  await createRoom(other, `other ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, muted)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-more').click()
  await screen.getByTestId('level-mentions').click()
  await browser.keyboard.press('Escape')

  await openRoom({ screen }, other)
  await bobSays(mutedId, `one ${stamp}`)
  await bobSays(mutedId, `two ${stamp}`)
  const row = screen.getByTestId('room-row').filter({ hasText: muted })
  await expect(row.getByTestId('unread-badge')).toHaveText('2', {
    timeout: 30_000
  })

  await openRoom({ screen }, muted)
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('a user switches the notification sound of this device', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  const sound = screen.getByTestId('notification-sound')
  await expect(sound).toBeVisible()
  const wasOn = await sound.isChecked()
  await sound.click()

  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  if (wasOn) {
    await expect(screen.getByTestId('notification-sound')).not.toBeChecked()
  } else {
    await expect(screen.getByTestId('notification-sound')).toBeChecked()
  }
})

test('the notification sound of a new device is on (D240)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  await expect(screen.getByTestId('notification-sound')).toBeChecked()
})

test('a user finds a mention in the activity view and jumps to it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Activity ${stamp}`, 'Hello')
  await bobMentionsAlice(roomId, `alice, check this ${stamp}`)
  await signIn({ app, browser, screen })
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

test('in the dark theme, the round composer button has a readable icon (#450)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = Date.now()
  await createRoom(`Contrast ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-dark').click()
  await app.open('/')
  await openRoom({ screen }, `Contrast ${stamp}`)
  await expect(screen.getByTestId('composer-voice')).toBeVisible()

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

test('a user switches to the dark theme, kept on reload', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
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

test('the theme of the common settings applies, and is changed there only', async ({
  app,
  browser,
  screen
}) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type'
  }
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
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() =>
      browser.evaluate(() =>
        document.documentElement.getAttribute('data-theme')
      )
    )
    .toBe('dark')

  await screen.getByTestId('open-settings').click()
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

  await browser.unroute('http://127.0.0.1:8008/.well-known/matrix/client')
  await browser.unroute(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost'
  )
  await browser.evaluate(() => {
    localStorage.removeItem('mui-mode')
    localStorage.removeItem('twake-chat.local-theme')
  })
})

test('the language of the common settings applies, and is changed there only', async ({
  app,
  browser,
  screen
}) => {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type'
  }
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
  await signIn({ app, browser, screen })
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

  await browser.unroute('http://127.0.0.1:8008/.well-known/matrix/client')
  await browser.unroute(
    'http://127.0.0.1:3001/_twake/v1/user_info/%40alice%3Alocalhost'
  )
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.display')
    localStorage.removeItem('twake-chat.local-language')
  })
})

test('a reload keeps the session of the tab, without signing in again', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await app.open('/')

  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 3_000
  })
  await expect(screen.getByTestId('sign-in')).toBeHidden()
})

function browserDeviceId(browser: Browser): Promise<string> {
  return browser.evaluate(
    () =>
      localStorage.getItem('twake-chat.matrix.device-id:@alice:localhost') ?? ''
  )
}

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

test('a new device that asks every other device reaches a verified one', async ({
  app,
  browser,
  screen
}) => {
  const other = verifiedAliceDevice()
  try {
    await other.printed('READY')
    await browser.route('**/_twake/recoveryWords**', route =>
      route.fulfill({ status: 500, body: '' })
    )
    await signIn({ app, browser, screen })
    await screen
      .getByTestId('security-banner')
      .getByRole('button')
      .click({ timeout: 60_000 })
    await screen.getByTestId('verify-with-device').click()

    await expect(screen.getByTestId('verification-dialog')).toContainText(
      'recovery key',
      { timeout: 30_000 }
    )
    await other.printed('INCOMING')
  } finally {
    other.stop()
  }
})

test('a user verifies their other device by showing it a QR code', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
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
    await expect(screen.getByTestId('verification-done')).toBeVisible()
    await other.printed('DONE')
  } finally {
    other.stop()
  }
})

test('a user without a camera is told so when they try to scan the code of the other device', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })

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

test('a fresh visit with no session goes straight to the SSO form, without the welcome page', async ({
  app,
  screen
}) => {
  await app.open('/')
  await expect(screen.getByLabel('Email Address')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('login')).toHaveCount(0)
  await expect(screen.getByTestId('sign-in')).toHaveCount(0)
})

test('a message that arrives after the « new security keys » line is drawn below it', async ({
  app,
  browser,
  screen
}) => {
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
  await newIdentity()
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Identity ${stamp}`)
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
