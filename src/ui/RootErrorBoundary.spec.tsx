/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import { I18nProvider } from '@/app/i18n'
import { reloadPage } from '@/app/reloadPage'
import { themed } from '@/test/renderWithTheme'

import { RootErrorBoundary } from './RootErrorBoundary'

/*
 * Need of 2026-11-18 (Clément, option b of D40): a child that throws while
 * rendering no longer leaves a white page; the screen offers « Recharger ».
 * The error still reaches Sentry through `onCaughtError` of `createRoot`.
 */

jest.mock('@/app/reloadPage', () => ({ reloadPage: jest.fn() }))

function Broken(): ReactElement {
  throw new Error('render failure')
}

const inFrench = (ui: ReactElement): ReactElement =>
  themed(<I18nProvider lang="fr">{ui}</I18nProvider>)

describe('the root error boundary', () => {
  let consoleError: jest.SpyInstance
  beforeEach(() => {
    // React logs the error it caught
    consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
  })
  afterEach(() => {
    consoleError.mockRestore()
  })

  it('shows the app as usual while nothing throws', () => {
    render(
      <RootErrorBoundary>
        <p>All fine</p>
      </RootErrorBoundary>
    )

    expect(screen.getByText('All fine')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Recharger' })).toBeNull()
  })

  it('shows a screen with « Recharger » instead of a white page', async () => {
    render(
      inFrench(
        <RootErrorBoundary>
          <Broken />
        </RootErrorBoundary>
      )
    )

    expect(
      await screen.findByRole('button', { name: 'Recharger' })
    ).toBeTruthy()
  })

  it('reloads the page when « Recharger » is pressed', async () => {
    render(
      inFrench(
        <RootErrorBoundary>
          <Broken />
        </RootErrorBoundary>
      )
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Recharger' }))

    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  it('lets the error reach onCaughtError of createRoot, for Sentry', () => {
    const onCaughtError = jest.fn()
    const container = document.createElement('div')
    document.body.append(container)
    ;(
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    const root = createRoot(container, { onCaughtError })

    act(() => {
      root.render(
        inFrench(
          <RootErrorBoundary>
            <Broken />
          </RootErrorBoundary>
        )
      )
    })

    expect(onCaughtError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'render failure' }),
      expect.anything()
    )
    act(() => {
      root.unmount()
    })
    container.remove()
  })
})
