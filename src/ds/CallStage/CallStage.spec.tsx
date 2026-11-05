/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallStage } from './CallStage'

jest.mock('@linagora/twake-icons', () => ({ Icon: () => null }))

function renderControl(load: () => Promise<() => string>): void {
  renderWithTheme(
    <CallStage
      label="Call"
      controlsLabel="Controls"
      tiles={[]}
      controls={[
        {
          label: 'Microphone',
          icon: null,
          onClick: () => undefined,
          menu: { label: 'Options', 'data-testid': 'options', load }
        },
        { label: 'Leave', icon: null, onClick: () => undefined }
      ]}
    />
  )
}

describe('the arrow of a call control', () => {
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe = (): void => undefined
      unobserve = (): void => undefined
      disconnect = (): void => undefined
    }
  })

  test('only a control with options has one', () => {
    renderControl(() => Promise.resolve(() => ''))

    expect(screen.getAllByTestId('options')).toHaveLength(1)
  })

  test('opens its menu once its content is read, not before', async () => {
    let answer: (content: () => string) => void = () => undefined
    renderControl(
      () =>
        new Promise(resolve => {
          answer = resolve
        })
    )

    fireEvent.click(screen.getByTestId('options'))
    expect(screen.queryByRole('menu')).toBeNull()

    answer(() => 'Fake microphone')
    expect(await screen.findByText('Fake microphone')).toBeTruthy()
    expect(screen.getByTestId('options').getAttribute('aria-expanded')).toBe(
      'true'
    )
  })

  test('Escape closes it', async () => {
    renderControl(() => Promise.resolve(() => 'Fake microphone'))

    fireEvent.click(screen.getByTestId('options'))
    fireEvent.keyDown(await screen.findByRole('menu'), { key: 'Escape' })

    expect(screen.getByTestId('options').getAttribute('aria-expanded')).toBe(
      'false'
    )
  })
})
