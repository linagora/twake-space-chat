import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import {
  bobMentionsAlice,
  bobMentionsRoom,
  bobReadsLastContent,
  createRoom,
  inviteAs,
  joinAs,
  login,
  registerStranger,
  saysMentioning
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the owner of a room notifies everyone with « @room »', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Room mention ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Room mention ${stamp}`)

  const input = screen.getByTestId('composer-input')
  await input.fill('@')
  await expect(screen.getByTestId('mention-suggestion').last()).toContainText(
    '@room'
  )
  await expect(
    screen.getByTestId('mention-suggestion').first()
  ).not.toContainText('@room')
  await input.press('Enter')
  await expect(input).not.toContainText('@room')
  await input.fill('@all')
  await expect(screen.getByTestId('mention-suggestion').first()).toContainText(
    '@room'
  )
  await input.press('Enter')
  await expect(input).toHaveText('@room ')
  await input.pressSequentially(`meeting ${stamp}`)
  await input.press('Enter')

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      body: `@room meeting ${stamp}`,
      'm.mentions': { room: true }
    })
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(sent.getByText('@room', { exact: true })).toBeVisible()
  await expect(sent.getByRole('link', { name: '@room' })).toHaveCount(0)
})

test('a person picked after « @ » shows marked in the field, and Backspace erases the name whole', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Mention mark ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mention mark ${stamp}`)
  const input = screen.getByTestId('composer-input')
  const marks = (): Promise<string[]> =>
    browser.evaluate(() =>
      [
        ...document.querySelectorAll(
          '[data-testid="composer-input"] [data-mention]'
        )
      ].map(mark => mark.textContent ?? '')
    )

  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await expect(input).toHaveText('bob ')
  await expect.poll(marks).toEqual(['bob'])

  await input.press('Backspace')
  await expect(input).toHaveText('bob')
  await input.press('Backspace')
  await expect(input).toHaveText('')
  await expect.poll(marks).toEqual([])
})

test('a mention stays a mention after an edit and in a draft', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Mention edit ${stamp}`, 'Hello')
  await createRoom(`Mention other ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mention edit ${stamp}`)
  const input = screen.getByTestId('composer-input')

  await input.fill('@bo')
  await input.press('Enter')
  await openRoom({ screen }, `Mention other ${stamp}`)
  await openRoom({ screen }, `Mention edit ${stamp}`)
  await input.pressSequentially(`can you check ${stamp}`)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: stamp })
  const pill = sent.getByRole('link', { name: 'bob' }).first()
  await expect(pill).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )

  await sent.getByTestId('message-hover').hover()
  await sent.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await input.pressSequentially(' please')
  await screen.getByTestId('composer-send').click()
  await expect(sent).toContainText('(edited)')
  await expect(sent.getByRole('link', { name: 'bob' }).first()).toHaveAttribute(
    'href',
    'https://matrix.to/#/%40bob%3Alocalhost'
  )
})

test('a room where the user is named shows « @ » alone on its row, without its count', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mention badge ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  await bobMentionsAlice(roomId, 'alice, can you look?')
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveText('@', {
    timeout: 30_000
  })
})

test('the person highlighted by the arrows after « @ » stays in view', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mention scroll ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  const alice = await login('alice')
  for (let index = 0; index < 5; index += 1) {
    const { strangerId, stranger } = await registerStranger(
      `scroll${String(index)}_`
    )
    await inviteAs(alice, roomId, strangerId)
    await joinAs(stranger, roomId)
  }
  await browser.setViewport({ width: 1280, height: 480 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const input = screen.getByTestId('composer-input')
  await input.fill('@')
  const options = screen.getByTestId('mention-suggestion')
  await expect(options).toHaveCount(7, { timeout: 30_000 })
  const listScrolls = await browser.evaluate(() => {
    const list = document.querySelector('[data-testid="mention-suggestions"]')
    return list ? list.scrollHeight > list.clientHeight : false
  })
  expect(listScrolls).toBe(true)

  const highlightedInView = (): Promise<boolean> =>
    browser.evaluate(() => {
      const list = document.querySelector('[data-testid="mention-suggestions"]')
      const option = list?.querySelector('[aria-selected="true"]')
      if (!list || !option) return false
      const box = option.getBoundingClientRect()
      const frame = list.getBoundingClientRect()
      const inList = box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1
      const inWindow = box.top >= 0 && box.bottom <= window.innerHeight
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2
      )
      return inList && inWindow && hit !== null && option.contains(hit)
    })

  for (let step = 1; step <= 7; step += 1) {
    await input.press('ArrowUp')
    await expect(options.nth((7 - step) % 7)).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await expect.poll(highlightedInView).toBe(true)
  }
  for (let step = 1; step <= 6; step += 1) {
    await input.press('ArrowDown')
    await expect(options.nth(step)).toHaveAttribute('aria-selected', 'true')
    await expect.poll(highlightedInView).toBe(true)
  }
})

interface PillLook {
  hue: number
  contrast: number
}

async function pillsOf(
  browser: Fixtures['browser'],
  stamp: string
): Promise<{ alice: PillLook; bob: PillLook } | null> {
  return browser.evaluate(
    ({ stamp }) => {
      type Rgba = [number, number, number, number]
      const parse = (colour: string): Rgba => {
        const n = (colour.match(/[\d.]+/g) ?? []).map(Number)
        if (colour.startsWith('color(')) {
          return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] as Rgba
        }
        return [n[0], n[1], n[2], n[3] ?? 1] as Rgba
      }
      const over = (top: Rgba, under: Rgba): Rgba => [
        top[0] * top[3] + under[0] * (1 - top[3]),
        top[1] * top[3] + under[1] * (1 - top[3]),
        top[2] * top[3] + under[2] * (1 - top[3]),
        1
      ]
      const luminance = ([r, g, b]: Rgba): number => {
        const [lr, lg, lb] = [r, g, b].map(value => {
          const c = value / 255
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
      }
      const hue = ([r, g, b]: Rgba): number => {
        const [cr, cg, cb] = [r / 255, g / 255, b / 255]
        const max = Math.max(cr, cg, cb)
        const d = max - Math.min(cr, cg, cb)
        if (d === 0) return NaN
        const h =
          max === cr
            ? ((cg - cb) / d) % 6
            : max === cg
              ? (cb - cr) / d + 2
              : (cr - cg) / d + 4
        return (h * 60 + 360) % 360
      }
      const message = [
        ...document.querySelectorAll('[data-testid="message"]')
      ].find(each => each.textContent?.includes(stamp))
      if (!message) return null
      const look = (localpart: string): PillLook | null => {
        const link = message.querySelector(
          `a[data-mention][href*="${encodeURIComponent(`@${localpart}:`)}"]`
        )
        if (!link) return null
        let bubble: Rgba = [255, 255, 255, 1]
        for (let el = link.parentElement; el; el = el.parentElement) {
          const background = parse(getComputedStyle(el).backgroundColor)
          if (background[3] > 0.99) {
            bubble = background
            break
          }
        }
        const style = getComputedStyle(link)
        const name = parse(style.color)
        const block = over(parse(style.backgroundColor), bubble)
        const [a, b] = [luminance(name), luminance(block)]
        return {
          hue: hue(name),
          contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        }
      }
      const alice = look('alice')
      const bob = look('bob')
      return alice && bob ? { alice, bob } : null
    },
    { stamp }
  )
}

test('a mention of the reader is orange, the others stay blue, readable in both themes', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Own mention ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await saysMentioning('bob', roomId, `received ${stamp}`, ['alice', 'bob'])
  await saysMentioning('alice', roomId, `own ${stamp}`, ['alice', 'bob'])
  await signIn({ app, browser, screen })

  const check = async (): Promise<void> => {
    await openRoom({ screen }, name)
    await expect(
      screen.getByTestId('message').filter({ hasText: `own ${stamp}` })
    ).toBeVisible({ timeout: 30_000 })
    for (const text of [`received ${stamp}`, `own ${stamp}`]) {
      const pills = await pillsOf(browser, text)
      expect(pills).not.toBeNull()
      if (!pills) return
      expect(pills.alice.hue).toBeGreaterThanOrEqual(15)
      expect(pills.alice.hue).toBeLessThanOrEqual(60)
      expect(pills.bob.hue).toBeGreaterThanOrEqual(180)
      expect(pills.bob.hue).toBeLessThanOrEqual(260)
      expect(pills.alice.contrast).toBeGreaterThanOrEqual(4.5)
      expect(pills.bob.contrast).toBeGreaterThanOrEqual(4.5)
    }
  }

  await check()

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-dark').click()
  await app.open('/')
  await check()

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('theme-system').click()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
})

test('« @room » is orange, opens the info of the room, and a person shows « @ » before the name', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Room pill ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobMentionsRoom(roomId, `plain (@room) ${stamp}`)
  await bobMentionsRoom(roomId, `html @room ${stamp}`, {
    html: `html <b>@room</b> ${stamp}`
  })
  await bobMentionsRoom(roomId, `old @room ${stamp}`, { mentions: false })
  await saysMentioning('bob', roomId, `person ${stamp}`, ['alice'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  for (const word of ['plain', 'html', 'old']) {
    const message = screen
      .getByTestId('message')
      .filter({ hasText: `${word}` })
      .filter({ hasText: stamp })
    const pill = message.locator('[data-mention-room]')
    await expect(pill).toHaveText('@room', { timeout: 30_000 })
    const hue = await pill.evaluate(element => {
      const [r = 0, g = 0, b = 0] = (
        getComputedStyle(element).color.match(/\d+(\.\d+)?/g) ?? []
      ).map(n => Number(n) / 255)
      const max = Math.max(r, g, b)
      const d = max - Math.min(r, g, b)
      const h =
        max === r
          ? ((g - b) / d) % 6
          : max === g
            ? (b - r) / d + 2
            : (r - g) / d + 4
      return (h * 60 + 360) % 360
    })
    expect(hue).toBeGreaterThanOrEqual(15)
    expect(hue).toBeLessThanOrEqual(60)
  }

  const person = await browser.evaluate(() => {
    const pills = [...document.querySelectorAll('[data-mention]')]
    const pill = pills.find(p => p.textContent === 'alice')
    return pill
      ? {
          text: pill.textContent,
          before: getComputedStyle(pill, '::before').content
        }
      : null
  })
  expect(person).toEqual({ text: 'alice', before: '"@"' })

  await expect(screen.getByTestId('info-panel')).toHaveCount(0)
  const roomPill = screen
    .getByTestId('message')
    .filter({ hasText: `plain (@room) ${stamp}` })
    .locator('[data-mention-room]')
  await roomPill.click()
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  await roomPill.click()
  await expect(screen.getByTestId('info-panel')).toBeVisible()
})
