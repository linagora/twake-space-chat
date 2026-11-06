/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { CHECK_VERSION_EVENT } from '@/app/newVersion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { NewVersionDialog } from './NewVersionDialog'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// A tab opened before a deployment runs the old build and just looks buggy:
// once the server serves another build, the tab offers a reload

const RUNNING = 'build-old'
const SERVED = 'build-new'
const INTERVAL = 1_000
const SNOOZE = 5_000

let visibility: DocumentVisibilityState = 'visible'

beforeAll(() => {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility
  })
})

beforeEach(() => {
  jest.useFakeTimers()
  visibility = 'visible'
})

afterEach(() => {
  jest.useRealTimers()
})

/** `timing` left out: the short times of the tests; a field undefined: its default. */
function renderDialog(
  served: () => Promise<string | null>,
  timing: { intervalMs?: number; snoozeMs?: number } = {
    intervalMs: INTERVAL,
    snoozeMs: SNOOZE
  }
): {
  fetchServed: jest.Mock
  reload: jest.Mock
  unmount: () => void
} {
  const fetchServed = jest.fn(served)
  const reload = jest.fn()
  const { unmount } = renderWithTheme(
    <NewVersionDialog
      running={RUNNING}
      fetchServed={fetchServed}
      reload={reload}
      intervalMs={timing.intervalMs}
      snoozeMs={timing.snoozeMs}
    />
  )
  return { fetchServed, reload, unmount }
}

const serves = (build: string | null) => () => Promise.resolve(build)

async function fire(event: Event, target: EventTarget = window): Promise<void> {
  await act(async () => {
    target.dispatchEvent(event)
    await Promise.resolve()
  })
}

async function wait(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms)
    await Promise.resolve()
  })
}

const dialog = (): Promise<HTMLElement> =>
  screen.findByRole('dialog', { name: 'newVersion.title' })

const noDialog = (): void => {
  expect(screen.queryByRole('dialog', { name: 'newVersion.title' })).toBeNull()
}

test('the page just loaded: no check, nothing shown', async () => {
  const { fetchServed } = renderDialog(serves(SERVED))

  await wait(INTERVAL - 1)

  expect(fetchServed).not.toHaveBeenCalled()
  noDialog()
})

test('back to the tab, a new build on the server offers a reload', async () => {
  renderDialog(serves(SERVED))

  await fire(new Event('focus'))

  const shown = await dialog()
  expect(shown.textContent).toContain('newVersion.body')
  screen.getByRole('button', { name: 'newVersion.reload' })
  screen.getByRole('button', { name: 'newVersion.later' })
})

test('the tab shown again offers the reload', async () => {
  renderDialog(serves(SERVED))

  await fire(new Event('visibilitychange'), document)

  await dialog()
})

test('the tab hidden asks nothing', async () => {
  const { fetchServed } = renderDialog(serves(SERVED))

  visibility = 'hidden'
  await fire(new Event('visibilitychange'), document)

  expect(fetchServed).not.toHaveBeenCalled()
  noDialog()
})

test('back online, a new build offers the reload', async () => {
  renderDialog(serves(SERVED))

  await fire(new Event('online'))

  await dialog()
})

test('a check asked by the app offers the reload', async () => {
  renderDialog(serves(SERVED))

  await fire(new Event(CHECK_VERSION_EVENT))

  await dialog()
})

test('a tab left open finds the new build on its own', async () => {
  renderDialog(serves(SERVED))

  await wait(INTERVAL)

  await dialog()
})

test('the same build on the server shows nothing', async () => {
  const { fetchServed } = renderDialog(serves(RUNNING))

  await fire(new Event('focus'))
  await wait(INTERVAL)

  expect(fetchServed).toHaveBeenCalled()
  noDialog()
})

test('an unknown answer shows nothing', async () => {
  const { fetchServed } = renderDialog(serves(null))

  await fire(new Event('focus'))
  await wait(INTERVAL)

  expect(fetchServed).toHaveBeenCalled()
  noDialog()
})

test('a check that fails shows nothing, and the next one still offers the reload', async () => {
  const { fetchServed } = renderDialog(serves(SERVED))
  fetchServed.mockImplementationOnce(() =>
    Promise.reject(new TypeError('Failed to fetch'))
  )

  await fire(new Event('focus'))
  noDialog()

  await fire(new Event('focus'))
  await dialog()
})

test('« Reload » reloads the page', async () => {
  const { reload } = renderDialog(serves(SERVED))
  await fire(new Event('focus'))

  fireEvent.click(
    await screen.findByRole('button', { name: 'newVersion.reload' })
  )

  expect(reload).toHaveBeenCalledTimes(1)
})

test('« Later » closes it and keeps the page as it is', async () => {
  const { reload } = renderDialog(serves(SERVED))
  await fire(new Event('focus'))

  fireEvent.click(
    await screen.findByRole('button', { name: 'newVersion.later' })
  )

  await waitFor(noDialog)
  expect(reload).not.toHaveBeenCalled()
})

test('after « Later », it is not offered again before the snooze is over', async () => {
  renderDialog(serves(SERVED))
  await fire(new Event('focus'))
  fireEvent.click(
    await screen.findByRole('button', { name: 'newVersion.later' })
  )
  await waitFor(noDialog)

  await fire(new Event('focus'))
  await wait(INTERVAL)
  await fire(new Event(CHECK_VERSION_EVENT))

  noDialog()
})

/** Shows the dialog, presses « Later »; answers when it was pressed. */
async function putOff(): Promise<number> {
  await fire(new Event('focus'))
  const later = await screen.findByRole('button', { name: 'newVersion.later' })
  const pressedAt = Date.now()
  fireEvent.click(later)
  await waitFor(noDialog)
  return pressedAt
}

/** Moves the clock to `ms` after `from` (waitFor moves it too). */
const waitUntil = (from: number, ms: number): Promise<void> =>
  wait(from + ms - Date.now())

test('once the snooze is over, the next check offers it again', async () => {
  renderDialog(serves(SERVED))
  const pressedAt = await putOff()

  await waitUntil(pressedAt, SNOOZE)
  await fire(new Event('focus'))

  await dialog()
})

const MINUTE = 60_000

test('a tab left open checks every 10 minutes by default', async () => {
  const { fetchServed } = renderDialog(serves(SERVED), {
    snoozeMs: SNOOZE
  })

  await wait(10 * MINUTE - 1)
  expect(fetchServed).not.toHaveBeenCalled()
  noDialog()

  await wait(1)
  await dialog()
})

test('« Later » puts it off for 30 minutes by default', async () => {
  renderDialog(serves(SERVED), { intervalMs: INTERVAL })
  const pressedAt = await putOff()

  await waitUntil(pressedAt, 30 * MINUTE - 1)
  await fire(new Event('focus'))
  noDialog()

  await wait(1)
  await fire(new Event('focus'))
  await dialog()
})

// A tab that leaves the app keeps no timer nor listener behind
test('once gone, it asks nothing more', async () => {
  const { fetchServed, unmount } = renderDialog(serves(SERVED))

  unmount()
  await wait(INTERVAL * 3)
  await fire(new Event('focus'))
  await fire(new Event('online'))

  expect(fetchServed).not.toHaveBeenCalled()
})
