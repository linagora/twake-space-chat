// The pen of the info of a room (D104): its picture, name and description,
// changed in the right panel (D236) by who may, absent for the others. A direct message
// keeps the name of the other person; its encryption is a switch of the info,
// for good (D203, D299), and it is never left either (D109).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import {
  aliceMarksDirectWithBob,
  bobRoomAliceJoined,
  createRoom,
  createRoomAlone,
  readRoomState
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

type Browser = Fixtures['browser']

/** Whether the avatar inside the element of `testId` draws a picture, within 30 s. */
async function showsPicture(
  browser: Browser,
  testId: string
): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const found = await browser.evaluate(
      id =>
        document.querySelector(`[data-testid="${id}"] .MuiAvatar-root img`) !==
        null,
      testId
    )
    if (found) return true
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  return false
}

test('Done with an empty name says why and focuses the name (D377, A10Y-5)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Edit empty ${String(Date.now())}`
  await createRoomAlone(name, 'Before the change')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-edit').click()

  await screen.getByTestId('edit-room-name').fill('')
  await expect(screen.getByTestId('edit-room-save')).toBeEnabled()
  await screen.getByTestId('edit-room-save').click()
  await expect(screen.getByText('This field cannot be empty.')).toBeVisible()
  await expect(screen.getByTestId('edit-room-name')).toBeFocused()
  await expect(screen.getByTestId('edit-room')).toBeVisible()
})

test('the owner of a room changes its picture, name and description from its info', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Edit room ${stamp}`
  const renamed = `Renamed room ${stamp}`
  await createRoomAlone(name, 'Before the change')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await screen.getByTestId('info-edit').click()
  const edit = screen.getByTestId('edit-room')
  await expect(screen.getByTestId('edit-room-name')).toHaveValue(name)
  // Its encryption too, off until turned on (D203)
  await expect(screen.getByTestId('edit-room-encrypted')).not.toBeChecked()
  // The pen on the picture is drawn whole and visible: not clipped, its pen
  // in a colour other than its own background
  const pen = await browser.evaluate(() => {
    const button = document.querySelector('[data-testid="edit-room-avatar"]')
    const svg = button?.querySelector('svg')
    if (!button || !svg) return null
    const box = button.getBoundingClientRect()
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2
    )
    return {
      topmost: hit !== null && button.contains(hit),
      inside:
        box.left >= 0 &&
        box.top >= 0 &&
        box.right <= window.innerWidth &&
        box.bottom <= window.innerHeight,
      svgWidth: svg.getBoundingClientRect().width,
      penColour: getComputedStyle(button).color,
      background: getComputedStyle(button).backgroundColor
    }
  })
  expect(pen).toMatchObject({ topmost: true, inside: true })
  expect(pen?.svgWidth).toBeGreaterThan(0)
  expect(pen?.penColour).not.toBe(pen?.background)
  await screen.getByTestId('edit-room-name').fill(renamed)
  await screen.getByTestId('edit-room-topic').fill('Where we plan')
  await screen.getByTestId('edit-room-avatar-input').setInputFiles(PHOTO)
  // The picture chosen shows before it is saved
  expect(await showsPicture(browser, 'edit-room')).toBe(true)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('edit-room-save').click()
  await expect(edit).toHaveCount(0, { timeout: 30_000 })

  const panel = screen.getByTestId('info-panel')
  await expect(panel).toContainText(renamed, { timeout: 30_000 })
  await expect(panel).toContainText('Where we plan')
  expect(await showsPicture(browser, 'info-panel')).toBe(true)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: renamed })
  ).toBeVisible()

  // A press on the picture shows it across the pane, the name on it; a
  // second press brings it back
  await screen.getByTestId('info-photo').click()
  const large = screen.getByTestId('info-photo-large')
  await expect(large).toBeVisible({ timeout: 30_000 })
  const widths = await browser.evaluate(() =>
    ['info-photo-large', 'info-panel'].map(
      id =>
        document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect()
          .width ?? 0
    )
  )
  expect(widths[0]).toBe(widths[1])
  await expect(panel.getByRole('heading', { name: renamed })).toBeVisible()
  await expectNoAxeViolations(browser)
  await large.click()
  await expect(screen.getByTestId('info-photo')).toBeVisible()
})

test('a member without the right to change a room sees no pen in its info', async ({
  app,
  browser,
  screen
}) => {
  const name = `Read only room ${String(Date.now())}`
  await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await expect(screen.getByTestId('info-more')).toBeVisible()
  await expect(screen.getByTestId('info-edit')).toHaveCount(0)
})

test('a direct message in the clear is encrypted from the switch of its info, for good, and is left from its card', async ({
  app,
  browser,
  screen
}) => {
  const name = `Direct no leave ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello Alice')
  await aliceMarksDirectWithBob(roomId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  await expect(screen.getByTestId('info-encrypted')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('delete-chat')).toHaveCount(0)
  // The switch is on the card (D299); the pen edits the contact (#494)
  const encrypted = screen.getByTestId('info-encrypted')
  await expect(encrypted).not.toBeChecked()
  await expect(screen.getByTestId('info-panel')).toContainText(
    'protects messages from being read by others'
  )
  // A safe zone inside the card, as the other cards (14 px above and below)
  const gap = await browser.evaluate(() => {
    const el = document.querySelector('[data-testid="info-encrypted"]')
    if (!el) return 0
    const card = el.closest('.MuiBox-root')?.parentElement
    const row = el.closest('label')
    if (!card || !row) return 0
    return row.getBoundingClientRect().top - card.getBoundingClientRect().top
  })
  expect(gap).toBeGreaterThanOrEqual(14)
  await expectNoAxeViolations(browser)
  // On once the server has it: a click, the state is awaited below
  await encrypted.click()
  await expect
    .poll(() => readRoomState(roomId, 'm.room.encryption', ''), {
      timeout: 30_000
    })
    .toMatchObject({ algorithm: 'm.megolm.v1.aes-sha2' })
  // On for good: the switch stays, on and greyed
  await expect(encrypted).toBeChecked({ timeout: 30_000 })
  await expect(encrypted).toBeDisabled()
  // Locked: only the switch fades; the texts keep their colour
  await expect(screen.getByText('End-to-end encryption').first()).toBeVisible()
  expect(
    await browser.evaluate(() => {
      const text = [...document.querySelectorAll('body *')].find(
        element => element.textContent === 'End-to-end encryption'
      )
      return text ? getComputedStyle(text).color : ''
    })
  ).not.toBe('rgba(66, 66, 68, 0.32)')

  // Nor among the rooms selected in the list
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('select-rooms').click()
  await expect(screen.getByTestId('bulk-leave')).toBeDisabled()
})

test('the name of a new group and of a room in edit stops at 100 characters', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long name ${stamp}`
  const long = 'a'.repeat(130)
  await createRoomAlone(name, '')
  await signIn({ app, browser, screen })

  // A new group: the field stops at 100, its counter shows from 80
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  await screen.getByTestId('create-name').fill('a'.repeat(85))
  await expect(screen.getByText('85/100')).toBeVisible()
  await screen.getByTestId('create-name').fill(long)
  await expect(screen.getByTestId('create-name')).toHaveValue('a'.repeat(100))
  await expect(screen.getByText('100/100')).toBeVisible()

  // The name of a room in its Edit page, the same
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-edit').click()
  await screen.getByTestId('edit-room-name').fill(long)
  await expect(screen.getByTestId('edit-room-name')).toHaveValue(
    'a'.repeat(100)
  )
  await expect(screen.getByText('100/100')).toBeVisible()
})

test('the pen on the picture never paints over the header of the edit panel when it scrolls', async ({
  app,
  browser,
  screen
}) => {
  const name = `Edit scroll ${String(Date.now())}`
  await createRoomAlone(name, 'Before the change')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('info-edit').click()
  await expect(screen.getByTestId('edit-room')).toBeVisible()

  // Scroll the panel until the centre of the pen is under its sticky header,
  // then ask what is on top there: the header, never the pen. Any other
  // answer fails: no scroller, or a pen that did not reach the header band
  const topmost = await browser.evaluate(() => {
    const pen = document.querySelector('[data-testid="edit-room-avatar"]')
    const panel = document.querySelector('[data-testid="edit-room"]')
    const header = panel?.querySelector('[data-testid="pane-header"]')
    if (!pen || !header) return 'missing'
    const band = header.getBoundingClientRect()
    let scroller: Element | null = null
    for (
      let node: Element | null = pen.parentElement;
      node && node !== document.body;
      node = node.parentElement
    ) {
      if (
        node.scrollHeight > node.clientHeight + 1 &&
        /auto|scroll/.test(getComputedStyle(node).overflowY)
      ) {
        scroller = node
        break
      }
    }
    if (!scroller) return 'no-scroller'
    const middle = pen.getBoundingClientRect()
    scroller.scrollTop += middle.top + middle.height / 2 - (band.bottom - 4)
    const box = pen.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    if (y < band.top || y > band.bottom) return 'pen-not-under-header'
    const hit = document.elementFromPoint(x, y)
    if (hit && pen.contains(hit)) return 'pen'
    return hit && header.contains(hit) ? 'header' : 'other'
  })
  expect(topmost).toBe('header')
})
