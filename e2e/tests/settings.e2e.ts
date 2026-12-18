import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceIgnores, newAliceDevice, newNamelessAliceDevice } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user copies the recovery key ToM keeps, after a warning', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  // Masked, as in the Flutter client: the key never shows on the screen
  const row = screen.getByTestId('recovery-key')
  await expect(row).toContainText('•'.repeat(32), { timeout: 30_000 })

  await row.getByTestId('recovery-key-copy').click()
  const warning = screen.getByRole('dialog')
  await expect(warning).toContainText('never share it')
  await warning.getByRole('button', { name: 'Copy' }).click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('settings-security')).toContainText(
    /Recovery key copied to the clipboard|could not be copied/
  )
})

// Issue #1571: another client reset the identity, ToM keeps a key that opens
// nothing. Not run here (nightly): ToM is given a key of another account
test('the recovery key ToM keeps is not offered when it no longer opens the encryption', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.route('**/_twake/recoveryWords**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ words: 'not the key of this account' })
    })
  )

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const row = screen.getByTestId('recovery-key')
  await expect(row).toContainText('no longer opens your encrypted messages', {
    timeout: 30_000
  })
  await expect(row.getByTestId('recovery-key-copy')).toHaveCount(0)
})

test('the recovery key row fits a 360 px window, Copy included', async ({
  app,
  browser,
  screen
}) => {
  await browser.setViewport({ width: 360, height: 700 })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.goto('/settings/security')
  const row = screen.getByTestId('recovery-key')
  await expect(row).toContainText('•'.repeat(4), { timeout: 30_000 })
  await expect(row.getByTestId('recovery-key-copy')).toBeVisible()

  // The button and the masked key themselves, not their scrolling ancestors:
  // the bullets once ran past the window behind an overflow-hidden parent
  const rights = await browser.evaluate(() => {
    const row = document.querySelector('[data-testid="recovery-key"]')
    const copy = document.querySelector('[data-testid="recovery-key-copy"]')
    if (!row || !copy) return null
    const key = [...row.querySelectorAll('*')].find(el =>
      el.textContent?.startsWith('\u2022')
    )
    return {
      width: window.innerWidth,
      copy: copy.getBoundingClientRect().right,
      key: key?.getBoundingClientRect().right ?? 9999,
      widest: Math.max(
        ...[...document.querySelectorAll('*')].map(
          el => el.getBoundingClientRect().right
        )
      )
    }
  })
  expect(rights).not.toBeNull()
  expect(rights?.width).toBe(360)
  expect(rights?.copy).toBeLessThanOrEqual(360)
  expect(rights?.key).toBeLessThanOrEqual(360)
  expect(rights?.widest).toBeLessThanOrEqual(361)
})

test('the device of this browser is listed by name, not by its id', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  // Named at sign-in from the browser and the system
  await expect(screen.getByTestId('device-list')).toContainText(
    /Twake Chat \(\w+ on \w+\)/,
    { timeout: 30_000 }
  )
})

test('the security settings, taller than the window, scroll in their pane, never the page', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await browser.setViewport({ width: 1280, height: 480 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  await expect(screen.getByTestId('device-list')).toBeVisible({
    timeout: 30_000
  })
  // A hidden status at the foot of the pane once stretched the page below it
  const overflow = await browser.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight
  )
  expect(overflow).toBe(0)
})

test('a user sees their profile first in the settings, and copies their id', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // As the Flutter client: the profile heads the settings
  await screen.getByTestId('open-settings').click()
  const profile = screen.getByTestId('profile-settings')
  await expect(profile.getByTestId('profile-name')).toBeVisible()
  await expect(profile.getByTestId('profile-id')).toHaveText(/^@alice:/)
  await expect(profile.getByTestId('profile-id-copy')).toBeVisible()

  await profile.getByTestId('profile-id-copy').click()
  // Copied, or told so where the browser refuses the clipboard
  await expect(profile).toContainText(/Copied|The browser refused the copy/)

  // The server lets alice change her name and picture (D239): « Edit » is
  // the dialog of Chat, not the link to the common settings
  await expect(profile.getByTestId('profile-edit-own')).toBeVisible()
})

test('a user changes her display name from the profile Edit and sees it (D239)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  const title = screen.getByTestId('profile-name')
  await expect(title).toBeVisible()
  // Her name from the SSO, even after an earlier run of this test was cut
  // short between the two renames
  const shown = (await title.textContent()) ?? ''
  const before = /^Alice \d+$/.test(shown) ? 'alice' : shown

  const rename = async (name: string): Promise<void> => {
    await screen
      .getByTestId('profile-settings')
      .getByTestId('profile-edit-own')
      .click()
    // The field holds her name before it is typed over: loaded late, the
    // profile would put it back and leave nothing to save
    const field = screen.getByTestId('edit-own-profile-name')
    await expect(field).toHaveValue((await title.textContent()) ?? '')
    await field.fill(name)
    await screen.getByTestId('edit-own-profile-save').click()
    await expect(screen.getByTestId('edit-own-profile')).toBeHidden()
    await expect(title).toHaveText(name, { timeout: 30_000 })
  }
  const renamed = `Alice ${String(Date.now())}`
  try {
    await rename(renamed)
  } finally {
    // The demo data of the stack keeps her name
    await rename(before)
  }
})

test('a user renames a device, and is offered to sign all the others out', async ({
  app,
  browser,
  screen
}) => {
  const deviceId = await newAliceDevice()
  await newAliceDevice()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const name = `Phone ${String(Date.now())}`
  const device = screen.getByTestId('device').filter({ hasText: deviceId })
  await device.getByTestId('device-rename').click()
  await screen.getByTestId('device-name').fill(name)
  await screen.getByTestId('device-name-save').click()
  await expect(
    screen.getByTestId('device').filter({ hasText: name })
  ).toBeVisible()

  // All at once, after a confirmation. Cancelled: alice is signed in
  // elsewhere by the other tests of the suite
  await screen.getByTestId('devices-sign-out-others').click()
  const confirm = screen.getByRole('dialog')
  await expect(confirm).toContainText(/Sign the \d+ other devices out\?/)
  await confirm.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByRole('dialog')).toHaveCount(0)
})

test('on a phone, the buttons of a device never cover its name or chips', async ({
  app,
  browser,
  screen
}) => {
  const deviceId = await newAliceDevice()
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()
  await expect(
    screen.getByTestId('device').filter({ hasText: deviceId })
  ).toBeVisible({ timeout: 30_000 })

  // Each button of a row is clear of the name, the pen and the chips
  const overlaps = await browser.evaluate(() =>
    [...document.querySelectorAll('[data-testid="device"]')].flatMap(row => {
      const boxes = (selector: string): DOMRect[] =>
        [...row.querySelectorAll(selector)].map(el =>
          el.getBoundingClientRect()
        )
      const labels = boxes('.MuiListItemText-primary > * > *')
      return boxes('button.MuiButton-root').filter(button =>
        labels.some(
          label =>
            button.left < label.right &&
            label.left < button.right &&
            button.top < label.bottom &&
            label.top < button.bottom
        )
      ).length
    })
  )
  expect(overlaps.every(count => count === 0)).toBe(true)
})

test('a device never seen shows its id once (#463)', async ({
  app,
  browser,
  screen
}) => {
  const deviceId = await newNamelessAliceDevice()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const device = screen.getByTestId('device').filter({ hasText: deviceId })
  await expect(device).toBeVisible()
  await expect(device.getByText(deviceId)).toHaveCount(1)
})

test('a user blocks another device of theirs, then unblocks it', async ({
  app,
  browser,
  screen
}) => {
  // A device with keys, as another client: the block is for those only
  const name = `Laptop ${String(Date.now())}`
  const other = spawn(
    process.execPath,
    [fileURLToPath(new URL('alice-keys-device.mjs', import.meta.url)), name],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '' }
    }
  )
  try {
    await new Promise<void>((resolve, reject) => {
      createInterface({ input: other.stdout }).on('line', line => {
        if (line.startsWith('KEYS ')) resolve()
        if (line.startsWith('FAILED')) reject(new Error(line))
      })
      other.on('exit', code => {
        reject(new Error(`The other device left with code ${String(code)}`))
      })
    })
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-security').click()

    const device = screen.getByTestId('device').filter({ hasText: name })
    await expect(device).toBeVisible({ timeout: 30_000 })
    await expect(device).not.toContainText('Blocked')
    // The current device cannot be blocked: only the others have the button
    await expect(screen.getByTestId('device-block').first()).toBeVisible()
    await device.getByTestId('device-block').click()
    const confirm = screen.getByRole('dialog')
    await expect(confirm).toContainText('stop sending message keys')
    await confirm.getByRole('button', { name: 'Block' }).click()
    await expect(device).toContainText('Blocked', { timeout: 30_000 })

    await device.getByTestId('device-block').click()
    await screen
      .getByRole('dialog')
      .getByRole('button', { name: 'Unblock' })
      .click()
    await expect(device).not.toContainText('Blocked', { timeout: 30_000 })
  } finally {
    other.kill('SIGTERM')
  }
})

test('a user stops ignoring a person from the settings', async ({
  app,
  browser,
  screen
}) => {
  const userId = `@ignored-${String(Date.now())}:localhost`
  await aliceIgnores(userId)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const person = screen
    .getByTestId('ignored-person')
    .filter({ hasText: userId })
  await person.getByRole('button', { name: 'Unblock user' }).click()
  await expect(person).toHaveCount(0)
})

test('a blocked person shows as a contact row: avatar, name, Matrix id and Unblock', async ({
  app,
  browser,
  screen
}) => {
  // Not in the directory: the Matrix id stands for the name
  const userId = `@blockedrow${String(Date.now())}:localhost`
  await aliceIgnores(userId)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const person = screen
    .getByTestId('ignored-person')
    .filter({ hasText: userId })
  await expect(person).toBeVisible({ timeout: 30_000 })
  await expect(person.getByText(userId).first()).toBeVisible()
  // The avatar of the row, 40 px, before the text
  const avatarWidth = await browser.evaluate((id: string) => {
    const row = [
      ...document.querySelectorAll('[data-testid="ignored-person"]')
    ].find(el => el.textContent.includes(id))
    return row?.querySelector('.MuiAvatar-root')?.getBoundingClientRect().width
  }, userId)
  expect(avatarWidth).toBe(40)
  await expect(
    person.getByRole('button', { name: 'Unblock user' })
  ).toBeVisible()
})

test('the profile block of the settings is a button that opens Profile', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()

  const block = screen.getByTestId('settings-profile')
  await expect(block).toBeVisible({ timeout: 30_000 })
  await block.click()
  await expect(
    screen.getByRole('heading', { level: 1, name: 'Profile' })
  ).toBeVisible({ timeout: 30_000 })
})

test('a user reads the public key of this device, in groups of four', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  // An ed25519 key: 43 characters of unpadded base64
  await expect(screen.getByTestId('own-device-key')).toHaveText(
    /^([A-Za-z0-9+/]{4} ){10}[A-Za-z0-9+/]{3}$/
  )
})

test('a user picks the language of the interface, kept on reload', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()

  await screen.getByRole('combobox', { name: 'Language' }).click()
  await screen.getByRole('option', { name: 'Français' }).click()
  await expect(
    screen.getByRole('heading', { name: 'Personnalisation', level: 1 })
  ).toBeVisible()
  // The field shows the name alone, its icon at the right, out of it
  await expect(screen.getByRole('combobox', { name: 'Langue' })).toHaveText(
    'Français'
  )

  await app.open('/settings/appearance')
  await expect(
    screen.getByRole('heading', { name: 'Personnalisation', level: 1 })
  ).toBeVisible({ timeout: 30_000 })

  // Back to the language of the browser for the tests that follow
  await screen.getByRole('combobox', { name: 'Langue' }).click()
  await screen.getByRole('option', { name: 'Comme le navigateur' }).click()
  await expect(
    screen.getByRole('heading', { name: 'Personalization', level: 1 })
  ).toBeVisible()
})

test('a user finds the help of the deployment in About', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-about').click()

  // `support_url` of the config.json served with the app
  await expect(screen.getByTestId('help-link')).toHaveAttribute(
    'href',
    /^https:\/\//
  )
})

test('the tab is titled by the settings section and the Create page (D377, A10Y-9, A10Y-11, UX-6)', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect
    .poll(() => browser.evaluate(() => document.title))
    .toMatch(/^(\(\d+\) )?Personalization · /)
  // The theme choices are named « Theme », not by the page
  await expect(
    screen.getByTestId('settings-appearance').getByRole('radiogroup', {
      name: 'Theme'
    })
  ).toBeVisible()

  await screen.getByTestId('open-security').click()
  // What to do with a device, and its id small under its name
  await expect(
    screen.getByText(/Sign out the devices you do not recognise/)
  ).toBeVisible()

  const origin = await browser.evaluate(() => location.origin)
  await browser.goto(`${origin}/new`)
  await expect
    .poll(() => browser.evaluate(() => document.title))
    .toMatch(/^(\(\d+\) )?Create · /)
})

test('every settings page has its title and bold section headings', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()

  // The page title is the level 1 heading, the sections level 2
  for (const [open, title, section] of [
    ['notifications', 'Notifications', 'Direct messages'],
    ['appearance', 'Personalization', 'Text size'],
    ['security', 'Security and devices', 'Recovery key']
  ]) {
    await screen.getByTestId(`open-${open}`).click()
    const page = screen.getByTestId(`settings-${open}`)
    await expect(
      page.getByRole('heading', { level: 1, name: title })
    ).toBeVisible({ timeout: 30_000 })
    await expect(
      page.getByRole('heading', { level: 2, name: section })
    ).toBeVisible({ timeout: 30_000 })
  }
  await screen.getByTestId('open-archive').click()
  await expect(screen.getByTestId('settings-archive')).toBeVisible()

  // The chosen page: primary blue on the select state
  await expect(screen.getByTestId('open-archive')).toHaveAttribute(
    'aria-current',
    'page'
  )
})

test('a thin line parts the groups of a settings page, the same space on each side', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(
    screen
      .getByTestId('settings-appearance')
      .getByRole('heading', { level: 2, name: 'Text size' })
  ).toBeVisible({ timeout: 30_000 })

  // Measured on the elements of the page: a line is one horizontal edge of
  // 1 px (a border on one side only, or a box 1 px high), never the frame of
  // a card or of a field. Counted among what the groups share as a parent.
  // A line drawn by a pseudo-element or a shadow has no box to measure the
  // space from: it is not seen here.
  const lines = () =>
    browser.evaluate((pageId: string) => {
      const page = document.querySelector(`[data-testid="${pageId}"]`)
      const headings = [...(page?.querySelectorAll('h2') ?? [])]
      const [first, second] = headings
      if (!first || !second) return null
      let groups: Element = first
      while (!headings.every(heading => groups.contains(heading))) {
        if (!groups.parentElement) return null
        groups = groups.parentElement
      }
      const edge = (style: CSSStyleDeclaration, side: string): number =>
        style.getPropertyValue(`border-${side}-style`) === 'none'
          ? 0
          : parseFloat(style.getPropertyValue(`border-${side}-width`))
      const drawn: { element: Element; top: number; bottom: number }[] = []
      for (const element of groups.querySelectorAll('*')) {
        const style = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        if (box.width < 200 || style.visibility === 'hidden') continue
        const top = edge(style, 'top')
        const bottom = edge(style, 'bottom')
        const sides = edge(style, 'left') + edge(style, 'right')
        if (sides > 0) continue
        if (top > 0 && top <= 1 && bottom === 0)
          drawn.push({ element, top: box.top, bottom: box.top + top })
        else if (bottom > 0 && bottom <= 1 && top === 0)
          drawn.push({ element, top: box.bottom - bottom, bottom: box.bottom })
        else if (
          top + bottom === 0 &&
          box.height > 0 &&
          box.height <= 1 &&
          style.backgroundColor !== 'rgba(0, 0, 0, 0)'
        )
          drawn.push({ element, top: box.top, bottom: box.bottom })
      }
      const firstTop = first.getBoundingClientRect().top
      const from = first.getBoundingClientRect().bottom
      const to = second.getBoundingClientRect().top
      const between = drawn.filter(
        line => line.top >= from - 0.5 && line.bottom <= to + 0.5
      )
      const [line] = between
      // What ends the first group: the lowest thing drawn above the line
      const lowest = line
        ? Math.max(
            ...[...groups.querySelectorAll('*')]
              .filter(
                element =>
                  element !== line.element &&
                  !element.contains(line.element) &&
                  !element.contains(second)
              )
              .map(element => element.getBoundingClientRect())
              .filter(box => box.height > 0 && box.bottom <= line.top + 0.5)
              .map(box => box.bottom)
          )
        : null
      return {
        aboveTheFirstGroup: drawn.filter(
          found => found.bottom <= firstTop + 0.5
        ).length,
        betweenTheTwoGroups: between.length,
        spaceAbove:
          line && lowest !== null ? Math.round(line.top - lowest) : null,
        spaceBelow: line ? Math.round(to - line.bottom) : null
      }
    }, 'settings-appearance')

  // One line between the first two groups, 16 px from each; none above the
  // first group, none between the controls of a group
  await expect.poll(lines, { timeout: 30_000 }).toEqual({
    aboveTheFirstGroup: 0,
    betweenTheTwoGroups: 1,
    spaceAbove: 16,
    spaceBelow: 16
  })

  // Compact: the line stays, 8 px from each group
  await screen.getByTestId('density-compact').click()
  await expect.poll(lines, { timeout: 30_000 }).toEqual({
    aboveTheFirstGroup: 0,
    betweenTheTwoGroups: 1,
    spaceAbove: 8,
    spaceBelow: 8
  })
})

test('the settings blocks stay 610 px wide, rows hover, choices are cards', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()
  const page = screen.getByTestId('settings-notifications')
  const section = page.getByRole('heading', { level: 2 }).first()
  await expect(section).toBeVisible({ timeout: 30_000 })
  // A wide window: the block keeps the width of the design
  const box = await page.getByTestId('directMessages-all').boundingBox()
  expect(box).not.toBeNull()
  const card = browser
    .locator('[data-testid="settings-notifications"] [role="radiogroup"]')
    .first()
  expect((await card.boundingBox())?.width).toBeLessThanOrEqual(610)

  // A choice is a row of a card with a check, not a radio button
  await page.getByTestId('directMessages-mentions').click()
  await expect(page.getByTestId('directMessages-mentions')).toBeChecked()

  // The list of the settings: a hover state on its rows
  const row = screen.getByTestId('open-appearance')
  const background = () =>
    browser.evaluate(() => {
      const el = document.querySelector('[data-testid="open-appearance"]')
      return el ? getComputedStyle(el).backgroundColor : ''
    })
  const before = await background()
  await row.hover()
  await expect.poll(background).not.toBe(before)
})
