/** @jest-environment jsdom */
// « Add from Twake Drive » turned the whole page white on dev (#1257, D760).
// Whatever fails in the picker of Drive, the conversation stays on screen
// with what was being written, no empty dialog is left over it, the user
// reads why in a toast (the error of an action is a toast, never an alert
// inside the dialog) and can try again; the failure reaches the diagnostics
// with the stage that failed, never with a token.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { createElement, type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { resetErrorReporting, startErrorReporting } from '@/app/errorReporting'
import {
  type DrivePick,
  type DrivePicker
} from '@/application/ports/DrivePicker'
import type * as IntentDialogModule from '@/ds/IntentDialog/IntentDialog'
import { type IntentDialogProps } from '@/ds/IntentDialog/IntentDialog'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatAppProvider } from './chatAppContext'
import { useDrivePicker } from './useDrivePicker'
import en from '../locales/en.json'

// The one fault a port cannot inject: the dialog itself breaking as it is
// drawn (Sentry, D724: an error thrown right under IntentDialog)
const mockDialog = { isBroken: false }
jest.mock('@/ds/IntentDialog/IntentDialog', () => {
  const actual = jest.requireActual<typeof IntentDialogModule>(
    '@/ds/IntentDialog/IntentDialog'
  )
  return {
    IntentDialog: (props: IntentDialogProps): ReactElement => {
      if (mockDialog.isBroken && props.open) {
        throw new Error('Maximum update depth exceeded')
      }
      return createElement(actual.IntentDialog, props)
    }
  }
})

const FAILED = 'Twake Drive could not be opened, or gave no file. Try again.'
const DRAFT = 'See the report I am attaching'
const SECRET = 'eyJhbGciOiJSUzI1NiJ9.c2VjcmV0.c2ln'

/** What Sentry is handed out of the page: the error, where, what failed. */
const sentToSentry = jest.fn<undefined, [Error, string, string, unknown?]>()
const onFiles = jest.fn()
let consoleError: jest.SpyInstance

beforeEach(async () => {
  mockDialog.isBroken = false
  sentToSentry.mockClear()
  onFiles.mockClear()
  // The path of the ui to Sentry for an error it caught (#1073)
  globalThis.reportError = jest.fn()
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {
    return undefined
  })
  await startErrorReporting(
    { dsn: 'https://key@sentry.test/1', environment: 'test' } as never,
    () =>
      Promise.resolve({
        startSentry: () => ({
          handlers: {},
          attach: () => () => undefined,
          setColorScheme: () => undefined,
          report: sentToSentry
        })
      } as never)
  )
})

afterEach(() => {
  consoleError.mockRestore()
  resetErrorReporting()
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

/** The failure of a stage, as the picker rejects with it. */
const failureAt = (stage: string, message = 'failed'): Error =>
  Object.assign(new Error(message), { stage })

/** The conversation around the picker: what is being written, and the « + ». */
function Conversation(): ReactElement {
  const { button, dialog } = useDrivePicker('!r', onFiles, jest.fn(), true)
  return (
    <main>
      <textarea aria-label="Message" defaultValue={DRAFT} />
      {button && (
        <button type="button" onClick={button.onClick}>
          {button.label}
        </button>
      )}
      {dialog}
    </main>
  )
}

function renderConversation(drivePicker: DrivePicker): void {
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    drivePicker
  })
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
            <Conversation />
          </ChatAppProvider>
        </QueryClientProvider>
      )}
    </I18n>
  )
}

const openDrive = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'Add from Twake Drive' }))
}

/** The stages Sentry was told, for Drive. */
const stagesReported = (): string[] =>
  sentToSentry.mock.calls
    .filter(([, area]) => area === 'drive')
    .map(([, , operation]) => operation)

/** The user reads the failure in a toast, with no dialog left over the page. */
async function expectToastAndNoDialog(): Promise<void> {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain(FAILED)
  expect(alert.closest('[role="dialog"]')).toBeNull()
}

const draft = (): string =>
  screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value

describe.each(['sdk', 'token', 'intent-create', 'intent-timeout'])(
  'the picker of Drive fails at « %s »',
  stage => {
    it('tells the user in a toast, never in an alert inside the dialog, and leaves no dialog', async () => {
      renderConversation(aPicker(() => Promise.reject(failureAt(stage))))

      openDrive()

      // Today the dialog stays, with the alert in it
      await waitFor(() => {
        const dialog = screen.queryByRole('dialog')
        expect(dialog && within(dialog).queryByRole('alert')).toBeNull()
      })
      await expectToastAndNoDialog()
    })

    it('keeps the conversation and what was being written', async () => {
      renderConversation(aPicker(() => Promise.reject(failureAt(stage))))

      openDrive()

      await expectToastAndNoDialog()
      expect(draft()).toBe(DRAFT)
    })

    it('reports the stage to the diagnostics', async () => {
      renderConversation(aPicker(() => Promise.reject(failureAt(stage))))

      openDrive()

      await waitFor(() => {
        expect(stagesReported()).toEqual([stage])
      })
    })
  }
)

// The frame of Drive itself gives up, or a picked file does not download:
// no stage of the list names it (which one does is left open)
test.each([
  ['the picker of Drive says it broke', new Error('The picker broke')],
  ['a picked file does not download', new Error('download_403')]
])('%s: a toast, no dialog left, the draft kept', async (_, cause) => {
  renderConversation(aPicker(() => Promise.reject(cause)))

  openDrive()

  await expectToastAndNoDialog()
  expect(draft()).toBe(DRAFT)
})

test('a failed picker can be asked again', async () => {
  const picker = aPicker(() => Promise.reject(failureAt('token')))
  renderConversation(picker)

  openDrive()
  await expectToastAndNoDialog()
  openDrive()

  await waitFor(() => {
    expect(picker.pick).toHaveBeenCalledTimes(2)
  })
})

// The stage is the name of an operation in the diagnostics: only a stage of
// the picker is one, never whatever an error happens to carry
test('a failure with a stage the picker does not know is reported, without that stage for name', async () => {
  const cause = failureAt('made-up')
  renderConversation(aPicker(() => Promise.reject(cause)))

  openDrive()

  await expectToastAndNoDialog()
  expect(globalThis.reportError).toHaveBeenCalledWith(cause)
  expect(stagesReported()).not.toContain('made-up')
})

test('what is reported of a failure never holds a token, even when its message does', async () => {
  const leaky = failureAt(
    'token',
    `GET https://alice.twake.app/auth/token_exchange?id_token=${SECRET} failed: 403`
  )
  renderConversation(aPicker(() => Promise.reject(leaky)))

  openDrive()

  await waitFor(() => {
    expect(stagesReported()).toEqual(['token'])
  })
  const sent = sentToSentry.mock.calls.map(
    ([error, , , cause]) => `${error.message} ${JSON.stringify(cause ?? {})}`
  )
  expect(sent.join()).not.toContain(SECRET)
})

describe('the dialog of Drive breaks while it is drawn', () => {
  beforeEach(() => {
    mockDialog.isBroken = true
  })

  it('keeps the conversation and what was being written on screen', () => {
    renderConversation(aPicker(() => new Promise(() => undefined)))

    expect(openDrive).not.toThrow()

    expect(draft()).toBe(DRAFT)
    expect(
      screen.getByRole('button', { name: 'Add from Twake Drive' })
    ).toBeTruthy()
  })

  it('tells the user in a toast', async () => {
    renderConversation(aPicker(() => new Promise(() => undefined)))

    expect(openDrive).not.toThrow()

    await expectToastAndNoDialog()
  })

  it('reports « render » to the diagnostics', async () => {
    renderConversation(aPicker(() => new Promise(() => undefined)))

    expect(openDrive).not.toThrow()

    await waitFor(() => {
      expect(stagesReported()).toEqual(['render'])
    })
  })

  it('opens again at the next try, once the dialog draws', async () => {
    const picker = aPicker(() => new Promise(() => undefined))
    renderConversation(picker)
    openDrive()
    await expectToastAndNoDialog()

    mockDialog.isBroken = false
    openDrive()

    expect(await screen.findByRole('dialog')).toBeTruthy()
    await waitFor(() => {
      expect(picker.pick).toHaveBeenCalledTimes(1)
    })
  })
})

describe('a picker of Drive that does not answer yet', () => {
  it('closes on Escape, and the picker is stopped', async () => {
    const picker = aPicker(() => new Promise(() => undefined))
    renderConversation(picker)
    openDrive()

    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(picker.stop).toHaveBeenCalled()
    expect(screen.queryByText(FAILED)).toBeNull()
    expect(draft()).toBe(DRAFT)
  })

  it('closes by the close button of the dialog, and the picker is stopped', async () => {
    const picker = aPicker(() => new Promise(() => undefined))
    renderConversation(picker)
    openDrive()

    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(picker.stop).toHaveBeenCalled()
    expect(stagesReported()).toEqual([])
  })
})

test('a successful pick is unchanged: the files go to the composer, nothing is told or reported', async () => {
  const file = new File(['pdf'], 'report.pdf', { type: 'application/pdf' })
  renderConversation(
    aPicker(() =>
      Promise.resolve({ kind: 'files', files: [file], shortcuts: 0 })
    )
  )

  openDrive()

  await waitFor(() => {
    expect(onFiles).toHaveBeenCalledWith([file], 0)
  })
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByText(FAILED)).toBeNull()
  expect(sentToSentry).not.toHaveBeenCalled()
  expect(draft()).toBe(DRAFT)
})
