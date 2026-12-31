/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { CHECK_VERSION_EVENT } from '@linagora/twake-react-new-version'
import { I18n } from 'twake-i18n'

import { CreatePage, PollDialog } from './lazyPanels'
import { orLoadFailed } from './panel'
import en from '../locales/en.json'

jest.mock('./PollDialog', () => {
  throw new Error('Loading chunk failed')
})
jest.mock('./CreatePage', () => {
  throw new Error('Loading chunk failed')
})

const MESSAGE = 'This part of the app could not load.'
const theme = createTheme({ cssVariables: true })
const reported = jest.fn()

beforeEach(() => {
  reported.mockClear()
  globalThis.reportError = reported
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'reportError')
})

const renderInApp = (panel: ReactElement): void => {
  render(
    <I18n
      lang="en"
      defaultLang="en"
      dictRequire={() => en}
      polyglot={null}
      context={null}
    >
      <ThemeProvider theme={theme}>
        <main>the rest of the app</main>
        {panel}
      </ThemeProvider>
    </I18n>
  )
}

const pollDialog = (onClose: () => void): ReactElement => (
  <PollDialog roomId="!room" onClose={onClose} onFailed={jest.fn()} />
)

test('a dialog that does not load says so, and the app stays on screen', async () => {
  renderInApp(pollDialog(jest.fn()))

  await screen.findByRole('dialog', { name: MESSAGE })
  screen.getByRole('button', { name: 'Retry' })
  screen.getByText('the rest of the app')
})

test('closing the notice closes the dialog for its host', async () => {
  const onClose = jest.fn()
  renderInApp(pollDialog(onClose))

  fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

  expect(onClose).toHaveBeenCalledTimes(1)
})

test('a screen that does not load says so in its place, with no dialog', async () => {
  renderInApp(<CreatePage />)

  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGE)
  screen.getByRole('button', { name: 'Retry' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
})

test('a part of the app that does not load is reported', async () => {
  const error = new Error('Loading chunk failed')

  await orLoadFailed<object>(() => Promise.reject(error))()

  expect(reported).toHaveBeenCalledWith(error)
})

test('a part that does not load asks for a check of the version', async () => {
  const asked = jest.fn()
  window.addEventListener(CHECK_VERSION_EVENT, asked)
  try {
    const load = orLoadFailed<object>(() =>
      Promise.reject(new Error('Loading chunk failed'))
    )

    await load()

    expect(asked).toHaveBeenCalledTimes(1)
    expect(reported).toHaveBeenCalledWith(expect.any(Error))
  } finally {
    window.removeEventListener(CHECK_VERSION_EVENT, asked)
  }
})
