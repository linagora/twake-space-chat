/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { CreatePage, orLoadFailed, PollDialog } from './lazyPanels'
import en from '../locales/en.json'

// A tab older than the deployment asks for chunks that are gone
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

// The host keeps it open otherwise, and it could never be opened again
test('closing the notice closes the dialog for its host', async () => {
  const onClose = jest.fn()
  renderInApp(pollDialog(onClose))

  fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

  expect(onClose).toHaveBeenCalledTimes(1)
})

// A screen has nothing to go back to: the notice takes its place, and the rest
// of the app stays usable around it
test('a screen that does not load says so in its place, with no dialog', async () => {
  renderInApp(<CreatePage />)

  expect((await screen.findByRole('alert')).textContent).toBe(MESSAGE)
  screen.getByRole('button', { name: 'Retry' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
})

// React.lazy keeps its first result for the module's lifetime: a screen case
// would only see the report of the first case to run, so it is checked here
test('a part of the app that does not load is reported', async () => {
  const error = new Error('Loading chunk failed')

  await orLoadFailed<object>(() => Promise.reject(error))()

  expect(reported).toHaveBeenCalledWith(error)
})
