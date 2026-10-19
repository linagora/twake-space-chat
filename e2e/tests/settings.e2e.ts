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

test('a user copies the recovery key ToM keeps, after a warning', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  // Masked, as in the Flutter client: the key never shows on the screen
  const row = screen.getByTestId('recovery-key')
  await expect(row).toContainText('•'.repeat(32), { timeout: 30_000 })

  await row.getByTestId('recovery-key-copy').click()
  const warning = screen.getByRole('dialog')
  await expect(warning).toContainText('do not share it')
  await warning.getByRole('button', { name: 'Copy' }).click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(screen.getByTestId('settings-security')).toContainText(
    /Recovery key copied|could not be copied/
  )
})

test('a user sees their profile first in the settings, and copies their id', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // As the Flutter client: the profile heads the settings
  await screen.getByTestId('open-settings').click()
  const profile = screen.getByTestId('profile-settings')
  await expect(profile.getByTestId('profile-id')).toHaveText(/^@alice:/)

  await profile.getByTestId('profile-id-copy').click()
  // Copied, or told so where the browser refuses the clipboard
  await expect(profile).toContainText(/Copied|The browser refused the copy/)

  // Chat never edits the profile (D18): the common settings do, when the
  // well-known names their page; otherwise it says where it comes from
  const edit = profile.getByTestId('profile-edit')
  if ((await edit.count()) > 0) {
    await expect(edit).toHaveAttribute('href', /^https?:\/\//)
    await expect(profile.getByTestId('account-delete')).toBeVisible()
  } else {
    await expect(profile).toContainText('come from your Twake account')
  }
})

test('a user renames a device, and is offered to sign all the others out', async fixtures => {
  const { screen } = fixtures
  const deviceId = await newAliceDevice()
  await newAliceDevice()
  await signIn(fixtures)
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
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(screen.getByRole('dialog')).toHaveCount(0)
})

test('a device never seen shows its id once (#463)', async fixtures => {
  const { screen } = fixtures
  const deviceId = await newNamelessAliceDevice()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const device = screen.getByTestId('device').filter({ hasText: deviceId })
  await expect(device).toBeVisible()
  await expect(device.getByText(deviceId)).toHaveCount(1)
})

test('a user blocks another device of theirs, then unblocks it', async fixtures => {
  const { screen } = fixtures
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
    await signIn(fixtures)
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

test('a user stops ignoring a person from the settings', async fixtures => {
  const { screen } = fixtures
  const userId = `@ignored-${String(Date.now())}:localhost`
  await aliceIgnores(userId)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  const person = screen
    .getByTestId('ignored-person')
    .filter({ hasText: userId })
  await person.getByRole('button', { name: 'Unblock user' }).click()
  await expect(person).toHaveCount(0)
})

test('a user reads the public key of this device, in groups of four', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-security').click()

  // An ed25519 key: 43 characters of unpadded base64
  await expect(screen.getByTestId('own-device-key')).toHaveText(
    /^([A-Za-z0-9+/]{4} ){10}[A-Za-z0-9+/]{3}$/
  )
})

test('a user picks the language of the interface, kept on reload', async fixtures => {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()

  await screen.getByRole('combobox', { name: 'Language' }).click()
  await screen.getByRole('option', { name: 'Français' }).click()
  await expect(
    screen.getByRole('heading', { name: 'Apparence', level: 1 })
  ).toBeVisible()

  await app.open('/settings/appearance')
  await expect(
    screen.getByRole('heading', { name: 'Apparence', level: 1 })
  ).toBeVisible({ timeout: 30_000 })

  // Back to the language of the browser for the tests that follow
  await screen.getByRole('combobox', { name: 'Langue' }).click()
  await screen.getByRole('option', { name: 'Comme le navigateur' }).click()
  await expect(
    screen.getByRole('heading', { name: 'Appearance', level: 1 })
  ).toBeVisible()
})

test('a user finds the help of the deployment in About', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-about').click()

  // `support_url` of the config.json served with the app
  await expect(screen.getByTestId('help-link')).toHaveAttribute(
    'href',
    /^https:\/\//
  )
})
