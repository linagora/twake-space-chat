// « Do not disturb » is the master push rule of the account, `.m.rule.master`
// (Matrix spec, push rules; Clément, 2026-11-10): the moon and the preset of
// « My status » read it and write it, nothing on the device keeps a copy. So
// it stays after a reload, is the same on every device, follows a change made
// by another client at once, silences the tab (no notification, no window
// for a call) and leaves the counts of the app as they were.
//
// The rule belongs to the account, not to this browser, and silences every
// session of it: these tests sign in as erin, whom no other test uses (two
// tests run at once, D652), set it through the client API first and turn it
// off in `finally`, so that a failure never leaves her silenced. They all
// switch that one rule: one at a time (a serial group), in one browser.
import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { openRoom, signedIn, type Fixtures } from './flows'
import {
  bobMentionsAlice,
  bobSays,
  createRoom,
  hasDoNotDisturb,
  notificationScheduleOf,
  setsDoNotDisturb,
  setsNotificationSchedule
} from './rooms'

const ME = 'erin'
const iHaveDoNotDisturb = (): Promise<boolean> => hasDoNotDisturb(ME)
const mySchedule = (): Promise<Record<string, unknown>> =>
  notificationScheduleOf(ME)
/** An hour of the day, `hour` from now (any sign), as « HH:00 ». */
const hourFrom = (now: number, hour: number): string =>
  `${String((((now + hour) % 24) + 24) % 24).padStart(2, '0')}:00`

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

type Shown = { title: string; body?: string }

/**
 * No push worker, so `new Notification` is used: a recorder in its place.
 * Once signed in: the group shares one browser, so the recorder may be there
 * already (an earlier test), never registered twice. Otherwise added, and the
 * page loaded again to run it.
 */
async function recordNotifications({ browser }: Fixtures): Promise<void> {
  if (await browser.evaluate(() => 'e2eShown' in window)) return
  await browser.addInitScript(() => {
    const shown: { title: string; body?: string }[] = []
    Object.assign(window, { e2eShown: shown })
    class Recorded {
      static readonly permission = 'granted'
      static requestPermission = (): Promise<string> =>
        Promise.resolve('granted')
      constructor(
        readonly title: string,
        options: NotificationOptions = {}
      ) {
        shown.push({ title, body: options.body })
      }
      close(): void {
        // Nothing to close
      }
    }
    Object.defineProperty(window, 'Notification', { value: Recorded })
    ServiceWorkerContainer.prototype.getRegistration = () =>
      Promise.resolve(undefined)
  })
  await browser.reload()
}

const shownSoFar = ({ browser }: Fixtures): Promise<Shown[]> =>
  browser.evaluate(() => (window as unknown as { e2eShown: Shown[] }).e2eShown)

describe('do not disturb', { serial: true }, () => {
  test('the moon turns the master rule of the account on: still on after a reload, and « My status » says Do not disturb', async fixtures => {
    const { browser, screen } = fixtures
    await setsDoNotDisturb(ME, false)
    try {
      await signedIn(fixtures, ME)
      const moon = screen.getByTestId('nav-dnd')
      await expect(moon).toHaveAttribute('aria-pressed', 'false', {
        timeout: 30_000
      })

      await moon.click()
      await expect(moon).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(true)

      await browser.reload()
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      await screen.getByTestId('app-bar-account').click()
      await screen.getByTestId('set-my-status').click()
      await expect(screen.getByTestId('status-preset-dnd')).toBeChecked({
        timeout: 30_000
      })
      await expectNoAxeViolations(browser)

      // Another preset turns it off (D439), on the server too
      await screen.getByTestId('status-preset-available').click()
      await screen.getByTestId('status-save').click()
      await expect(screen.getByTestId('status-field')).toHaveCount(0)
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'false',
        { timeout: 30_000 }
      )
      await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(false)
    } finally {
      await setsDoNotDisturb(ME, false)
    }
  })

  test('another client turning the master rule on or off shows on the moon at once, without a reload', async fixtures => {
    const { screen } = fixtures
    await setsDoNotDisturb(ME, false)
    try {
      await signedIn(fixtures, ME)
      const moon = screen.getByTestId('nav-dnd')
      await expect(moon).toHaveAttribute('aria-pressed', 'false', {
        timeout: 30_000
      })

      await setsDoNotDisturb(ME, true)
      await expect(moon).toHaveAttribute('aria-pressed', 'true', {
        timeout: 30_000
      })

      await setsDoNotDisturb(ME, false)
      await expect(moon).toHaveAttribute('aria-pressed', 'false', {
        timeout: 30_000
      })
    } finally {
      await setsDoNotDisturb(ME, false)
    }
  })

  // The preset of « My status » turns the rule on, the moon shows it, another
  // preset turns it off (D439)
  test('a user picks a status preset, and Do not disturb follows it (D439)', async fixtures => {
    const { screen } = fixtures
    await setsDoNotDisturb(ME, false)
    try {
      await signedIn(fixtures, ME)

      await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
      await screen.getByTestId('set-my-status').click()
      // Each preset shows its colour: green, orange, red, grey (Dxxx), and a
      // beach for « On holiday »
      for (const dot of ['success', 'warning', 'error', 'disabled']) {
        await expect(screen.getByTestId(`choice-dot-${dot}`)).toBeVisible()
      }
      await expect(screen.getByTestId('choice-dot-emoji')).toHaveText('🏖️')
      await screen.getByTestId('status-preset-dnd').click()
      await screen.getByTestId('status-save').click()
      await expect(screen.getByTestId('status-field')).toHaveCount(0)

      // The moon is on, the server holds the rule, the dialog shows the preset
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(true)
      await screen.getByTestId('app-bar-account').click()
      await screen.getByTestId('set-my-status').click()
      await expect(screen.getByTestId('status-preset-dnd')).toBeChecked()
      await screen.getByTestId('status-preset-away').click()
      await screen.getByTestId('status-save').click()
      await expect(screen.getByTestId('status-field')).toHaveCount(0)
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'false',
        { timeout: 30_000 }
      )
      await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(false)
      await screen.getByTestId('app-bar-account').click()
      await screen.getByTestId('set-my-status').click()
      await expect(screen.getByTestId('status-preset-away')).toBeChecked()
      await expect(screen.getByTestId('status-preset-dnd')).not.toBeChecked()
      await screen.getByTestId('status-preset-vacation').click()
      await screen.getByTestId('status-save').click()
      await expect(screen.getByTestId('status-field')).toHaveCount(0)
      await screen.getByTestId('app-bar-account').click()
      await screen.getByTestId('set-my-status').click()
      await expect(screen.getByTestId('status-preset-vacation')).toBeChecked()
    } finally {
      await setsDoNotDisturb(ME, false)
    }
  })

  test('in Do not disturb, a message of bob tells nothing, yet his mention still counts in the Activity', async fixtures => {
    const { screen } = fixtures
    const stamp = String(Date.now())
    const here = `Quiet here ${stamp}`
    const elsewhere = `Quiet elsewhere ${stamp}`
    await createRoom(here, 'Hello', [], { owner: ME })
    const elsewhereId = await createRoom(elsewhere, 'Hello', [], {
      owner: ME
    })
    await setsDoNotDisturb(ME, true)
    try {
      await signedIn(fixtures, ME)
      await recordNotifications(fixtures)
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 30_000 }
      )
      await openRoom(fixtures, here)

      await bobSays(elsewhereId, `news ${stamp}`)
      await bobMentionsAlice(elsewhereId, `erin, look ${stamp}`, ME)
      // Both arrived: the row of the room shows the last one
      const row = screen.getByTestId('room-row').filter({ hasText: elsewhere })
      await expect(row.getByTestId('room-preview')).toContainText(
        `erin, look ${stamp}`,
        { timeout: 30_000 }
      )

      // Not a notification of the tab, not even for the mention
      const told = await shownSoFar(fixtures)
      expect(told.filter(shown => (shown.body ?? '').includes(stamp))).toEqual(
        []
      )

      // The counts of the app are as without Do not disturb
      await expect(screen.getByTestId('activity-count')).toBeVisible({
        timeout: 30_000
      })
      await screen.getByTestId('nav-activity').click()
      await expect(
        screen
          .getByTestId('activity-mention')
          .filter({ hasText: `erin, look ${stamp}` })
      ).toBeVisible({ timeout: 30_000 })

      // Off again (another device): the next message is told, so the silence
      // above was Do not disturb, not a tab that tells nothing
      await setsDoNotDisturb(ME, false)
      await screen.getByTestId('nav-chat').click()
      await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
        'aria-pressed',
        'false',
        { timeout: 30_000 }
      )
      await bobSays(elsewhereId, `back ${stamp}`)
      await expect
        .poll(
          async () =>
            (await shownSoFar(fixtures)).filter(shown =>
              (shown.body ?? '').includes(`back ${stamp}`)
            ).length,
          { timeout: 30_000 }
        )
        .toBe(1)
    } finally {
      await setsDoNotDisturb(ME, false)
    }
  })

  test(
    'the moon of the room list silences the calls of bob: no window while on, the next call rings once off',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const quiet = `Moon call ${stamp}`
      const loud = `Moon off ${stamp}`
      const quietId = await createRoom(quiet, 'Busy now', [], { owner: ME })
      const loudId = await createRoom(loud, 'Free again', [], { owner: ME })
      await setsDoNotDisturb(ME, false)
      const bobs: { stop: () => void }[] = []
      try {
        await signedIn(fixtures, ME)
        await recordNotifications(fixtures)
        const moon = screen.getByTestId('nav-dnd')
        await expect(moon).toHaveAttribute('aria-pressed', 'false', {
          timeout: 30_000
        })
        await moon.click()
        await expect(moon).toHaveAttribute('aria-pressed', 'true')
        // On the server before bob calls: the ring must meet the rule
        await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(true)

        bobs.push(await bobJoinsTheCall(app.baseUrl ?? '', quietId))
        await openRoom(fixtures, quiet)
        // The call reached erin: the room says it, nothing rings
        await expect(screen.getByTestId('ongoing-call')).toBeVisible({
          timeout: 30_000
        })
        await new Promise(resolve => setTimeout(resolve, 3_000))
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        expect(
          (await shownSoFar(fixtures)).filter(shown =>
            `${shown.title} ${shown.body ?? ''}`.includes(stamp)
          )
        ).toEqual([])

        // The first call ends before the moon goes off. A ring that started in
        // Do not disturb and still rings when it ends shows: the window reads
        // the rule live (useIsRinging, IncomingCallBanner). Left going, the
        // window that opens below could be that call's, not the second's
        bobs[0]?.stop()
        await expect(screen.getByTestId('ongoing-call')).toHaveCount(0, {
          timeout: 60_000
        })

        // The moon again: off, on the server too
        await screen.getByTestId('nav-chat').click()
        await moon.click()
        await expect(moon).toHaveAttribute('aria-pressed', 'false')
        await expect.poll(iHaveDoNotDisturb, { timeout: 30_000 }).toBe(false)

        // The next call of bob rings: the window, for that call
        bobs.push(await bobJoinsTheCall(app.baseUrl ?? '', loudId))
        await expect(
          screen
            .getByTestId('incoming-call')
            .filter({ hasText: `is calling you in ${loud}` })
        ).toBeVisible({ timeout: 30_000 })
        await screen.getByTestId('decline-call').click()
      } finally {
        for (const bob of bobs) bob.stop()
        await setsDoNotDisturb(ME, false)
      }
    }
  )

  test(
    'in Do not disturb set on another device, a call of bob opens no window and tells nothing: the room still says it',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Quiet call ${stamp}`, 'Busy now', [], {
        owner: ME
      })
      await setsDoNotDisturb(ME, true)
      try {
        await signedIn(fixtures, ME)
        await recordNotifications(fixtures)
        await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 30_000 }
        )
        const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
        try {
          await app.open(`/rooms/${encodeURIComponent(roomId)}`)
          await expect(screen.getByTestId('ongoing-call')).toBeVisible({
            timeout: 30_000
          })
          await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
          expect(
            (await shownSoFar(fixtures)).filter(shown =>
              `${shown.title} ${shown.body ?? ''}`.includes(stamp)
            )
          ).toEqual([])
        } finally {
          bob.stop()
        }
      } finally {
        await setsDoNotDisturb(ME, false)
      }
    }
  )

  // The notification schedule (Clément, 2026-11-20): account data of every
  // device, set in Settings › Notifications. Outside its hours the tab tells
  // nothing, the Activity still counts, and the moon stays off: the client
  // never writes the master rule for it (a module of Synapse does). Erin's
  // schedule silences her too: in this serial group, cleared in `finally`.
  test(
    'outside the notification schedule set in Settings, a mention of bob tells nothing yet counts in the Activity; within it the next message is told',
    { timeout: 300_000 },
    async fixtures => {
      const { browser, screen } = fixtures
      const stamp = String(Date.now())
      const here = `Schedule here ${stamp}`
      const elsewhere = `Schedule elsewhere ${stamp}`
      await createRoom(here, 'Hello', [], { owner: ME })
      const elsewhereId = await createRoom(elsewhere, 'Hello', [], {
        owner: ME
      })
      await setsNotificationSchedule(ME, {})
      await setsDoNotDisturb(ME, false)
      try {
        await signedIn(fixtures, ME)
        await recordNotifications(fixtures)

        // Settings › Notifications: the schedule is turned on
        await browser.goto('/settings/notifications')
        const toggle = screen.getByRole('switch', { name: /schedule/i })
        await expect(toggle).not.toBeChecked({ timeout: 30_000 })
        await toggle.click()
        await expect(toggle).toBeChecked()
        // In the zone of the browser, shown
        const zone = await browser.evaluate(
          () => Intl.DateTimeFormat().resolvedOptions().timeZone
        )
        await expect
          .poll(async () => (await mySchedule()).timezone, { timeout: 30_000 })
          .toBe(zone)
        // As text or as the value of a field
        await expect
          .poll(() =>
            browser.evaluate(
              (name: string) =>
                document.body.innerText.includes(name) ||
                [...document.querySelectorAll('input, select')].some(
                  field => (field as HTMLInputElement).value === name
                ),
              zone
            )
          )
          .toBe(true)

        // Hours that leave now out: from two to three hours from now
        const hour = await browser.evaluate(() => new Date().getHours())
        const start = hourFrom(hour, 2)
        const end = hourFrom(hour, 3)
        await screen.getByLabel(/^start/i).fill(start)
        await expect
          .poll(async () => (await mySchedule()).start, { timeout: 30_000 })
          .toBe(start)
        await screen.getByLabel(/^end/i).fill(end)
        await expect
          .poll(async () => (await mySchedule()).end, { timeout: 30_000 })
          .toBe(end)
        expect((await mySchedule()).enabled).toBe(true)
        await expectNoAxeViolations(browser)

        // The moon is not the schedule: off, on the server too
        await screen.getByTestId('nav-chat').click()
        await expect(screen.getByTestId('nav-dnd')).toHaveAttribute(
          'aria-pressed',
          'false',
          { timeout: 30_000 }
        )
        expect(await iHaveDoNotDisturb()).toBe(false)

        await openRoom(fixtures, here)
        await bobMentionsAlice(elsewhereId, `erin, late ${stamp}`, ME)
        const row = screen
          .getByTestId('room-row')
          .filter({ hasText: elsewhere })
        await expect(row.getByTestId('room-preview')).toContainText(
          `erin, late ${stamp}`,
          { timeout: 30_000 }
        )
        // Not told, not even the mention
        expect(
          (await shownSoFar(fixtures)).filter(shown =>
            (shown.body ?? '').includes(stamp)
          )
        ).toEqual([])
        // Counted as without a schedule
        await expect(screen.getByTestId('activity-count')).toBeVisible({
          timeout: 30_000
        })
        await screen.getByTestId('nav-activity').click()
        await expect(
          screen
            .getByTestId('activity-mention')
            .filter({ hasText: `erin, late ${stamp}` })
        ).toBeVisible({ timeout: 30_000 })
        expect(await iHaveDoNotDisturb()).toBe(false)

        // Another device moves the hours around now (in UTC): the settings
        // follow without a reload, and the next message is told
        const utcHour = new Date().getUTCHours()
        const around = {
          enabled: true,
          timezone: 'UTC',
          days: [1, 2, 3, 4, 5, 6, 7],
          start: hourFrom(utcHour, -1),
          end: hourFrom(utcHour, 1)
        }
        await setsNotificationSchedule(ME, around)
        await screen.getByTestId('open-settings').click()
        await screen.getByTestId('open-notifications').click()
        await expect(screen.getByLabel(/^start/i)).toHaveValue(around.start, {
          timeout: 30_000
        })
        await screen.getByTestId('nav-chat').click()
        await openRoom(fixtures, here)
        await bobSays(elsewhereId, `back ${stamp}`)
        await expect
          .poll(
            async () =>
              (await shownSoFar(fixtures)).filter(shown =>
                (shown.body ?? '').includes(`back ${stamp}`)
              ).length,
            { timeout: 30_000 }
          )
          .toBe(1)
      } finally {
        await setsNotificationSchedule(ME, {})
        await setsDoNotDisturb(ME, false)
      }
    }
  )
})
