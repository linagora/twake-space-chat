/** @jest-environment jsdom */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'
import { I18n } from 'twake-i18n'

import { PollDialog } from './lazyPanels'
import en from '../locales/en.json'

// A tab older than the deployment asks for a chunk that is gone
jest.mock('./PollDialog', () => {
  throw new Error('Loading chunk failed')
})

const theme = createTheme({ cssVariables: true })

const reported = jest.fn()

beforeEach(() => {
  reported.mockClear()
  globalThis.reportError = reported
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
})

const renderFailingPanel = (): void => {
  const props = {} as Parameters<typeof PollDialog>[0]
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
        <PollDialog {...props} />
      </ThemeProvider>
    </I18n>
  )
}

test('a panel that does not load says so, and the app stays on screen', async () => {
  renderFailingPanel()

  await screen.findByRole('dialog', {
    name: 'This part of the app could not load.'
  })
  screen.getByText('the rest of the app')
  screen.getByRole('button', { name: 'Retry' })
  expect(reported).toHaveBeenCalledWith(expect.any(Error))
})

test('the user closes the notice and goes on', async () => {
  renderFailingPanel()

  fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  screen.getByText('the rest of the app')
})
