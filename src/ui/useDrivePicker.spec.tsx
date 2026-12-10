/** @jest-environment jsdom */
// « Add from Twake Drive » that fails tells the user to try again, and the
// failure reaches error reporting with its cause, so that a Drive that did not
// load can be told from a download that failed (#1073). A cancel is no error.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import {
  type DrivePick,
  type DrivePicker
} from '@/application/ports/DrivePicker'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatAppProvider } from './chatAppContext'
import { useDrivePicker } from './useDrivePicker'
import en from '../locales/en.json'

const FAILED = 'Twake Drive could not be opened, or gave no file. Try again.'
const reported = jest.fn()

beforeEach(() => {
  reported.mockClear()
  // The path to Sentry of the ui, with the consent of the user (D40)
  globalThis.reportError = reported
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'reportError')
})

function aPicker(pick: () => Promise<DrivePick | null>): DrivePicker {
  return {
    isSignedIn: () => true,
    signIn: () => Promise.resolve(),
    pick: jest.fn(pick),
    stop: jest.fn()
  }
}

function Composer(): ReactElement {
  const { button, dialog } = useDrivePicker('!r', jest.fn(), jest.fn(), true)
  return (
    <>
      {button && (
        <button type="button" onClick={button.onClick}>
          {button.label}
        </button>
      )}
      {dialog}
    </>
  )
}

function renderComposer(drivePicker: DrivePicker): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    drivePicker
  })
  // With the toasts of the app: a failure is told in one (#1257, D760)
  renderWithTheme(
    // The toasts inside the i18n of the app, as `App` mounts them: the Close
    // button of an error toast is translated
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => en}
      polyglot={null}
      context={null}
    >
      {withToasts(
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
          >
            <Composer />
          </ChatAppProvider>
        </QueryClientProvider>
      )}
    </I18n>
  )
}

const openDrive = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Add from Twake Drive' }))
}

// Each way the picker fails says why in its error: the report keeps it whole
test.each([
  ['Drive was not signed in', new Error('not_signed_in')],
  ['no Drive app serves the picker', new Error('Unable to find a service')],
  ['the picked file did not download', new Error('download_403')],
  ['the network dropped', new TypeError('Failed to fetch')]
])('a pick that fails is reported with its cause: %s', async (_, cause) => {
  renderComposer(aPicker(() => Promise.reject(cause)))

  openDrive()

  await waitFor(() => {
    expect(reported).toHaveBeenCalledWith(cause)
  })
})

// The user is told to try again, wherever the app says it (a toast since
// #1257, D760; `useDrivePicker.failures.spec.tsx` pins where)
test('a pick that fails still tells the user to try again', async () => {
  renderComposer(aPicker(() => Promise.reject(new Error('download_500'))))

  openDrive()

  await screen.findByText(FAILED)
})

test('closing the picker without a file reports nothing', async () => {
  const picker = aPicker(() => Promise.resolve(null))
  renderComposer(picker)

  openDrive()

  await waitFor(() => {
    expect(picker.pick).toHaveBeenCalledTimes(1)
  })
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  expect(screen.queryByText(FAILED)).toBeNull()
  expect(reported).not.toHaveBeenCalled()
})

/*
 * Production Sentry: « Maximum update depth exceeded » from a `ref` callback
 * under IntentDialog, whose box hands the owner its node through `setContainer`.
 * Whatever the picker says while it is open (ready, close button, a failure),
 * the owner re-renders and the picker is shown once, in one box.
 */
describe('the box of the picker while the owner re-renders', () => {
  it('shows the picker once in one box, whatever it says while open', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {
      return undefined
    })
    let options: Parameters<DrivePicker['pick']>[1] | undefined
    const containers: HTMLElement[] = []
    const picker = aPicker(() => new Promise<DrivePick | null>(() => undefined))
    picker.pick = jest.fn((container, given) => {
      containers.push(container)
      options = given
      return new Promise<DrivePick | null>(() => undefined)
    })
    renderComposer(picker)

    openDrive()
    await waitFor(() => {
      expect(picker.pick).toHaveBeenCalledTimes(1)
    })
    for (let i = 0; i < 5; i++) {
      act(() => {
        options?.onCloseButton(i % 2 === 0)
        options?.onReady()
      })
    }

    expect(errors.mock.calls.map(String).join()).not.toContain(
      'Maximum update depth'
    )
    expect(picker.pick).toHaveBeenCalledTimes(1)
    expect(picker.stop).not.toHaveBeenCalled()
    expect(containers).toEqual([screen.getByTestId('drive-picker')])
    errors.mockRestore()
  })

  it('does not ask the picker again when it fails after being shown', async () => {
    const picker = aPicker(() => Promise.reject(new Error('download_500')))

    renderComposer(picker)
    openDrive()

    await screen.findByText(FAILED)
    // Asked once: no loop. The dialog closes on a failure since #1257
    // (D760), which stops the picker: `stop` is no longer pinned here
    expect(picker.pick).toHaveBeenCalledTimes(1)
  })
})

test('the skeleton of Drive shows until the picker is ready, at each opening', async () => {
  let options: Parameters<DrivePicker['pick']>[1] | undefined
  const picker = aPicker(jest.fn())
  picker.pick = jest.fn((_, given) => {
    options = given
    return new Promise<DrivePick | null>(() => undefined)
  })
  renderComposer(picker)
  const busy = (): string | null =>
    screen.getByTestId('drive-picker').getAttribute('aria-busy')

  openDrive()

  await screen.findByTestId('drive-skeleton')
  expect(busy()).toBe('true')

  act(() => {
    options?.onReady()
  })

  expect(screen.queryByTestId('drive-skeleton')).toBeNull()
  expect(busy()).toBeNull()

  act(() => {
    options?.onCloseButton(true)
  })
  fireEvent.click(screen.getByTestId('drive-close'))
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  openDrive()

  await screen.findByTestId('drive-skeleton')
  expect(busy()).toBe('true')
})
