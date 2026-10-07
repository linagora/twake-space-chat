/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement, type ReactNode } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { ChatShell } from './ChatShell'

const theme = createTheme({
  cssVariables: true,
  colorSchemes: { light: true, dark: true }
})

function themed(children: ReactNode): ReactElement {
  return <ThemeProvider theme={theme}>{children}</ThemeProvider>
}

const labels = {
  start: 'Conversations',
  main: 'Conversation',
  end: 'Details',
  rail: 'Sections'
}

// jsdom lays nothing out: every element counts as shown
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
})

describe('ChatShell', () => {
  it('gives the app bar the one banner and the rail a navigation of its own', () => {
    render(
      themed(
        <ChatShell
          labels={labels}
          appBar={<header>bar</header>}
          rail={<span>rail</span>}
          start={<span>list</span>}
          main={<span>chat</span>}
        />
      )
    )

    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeTruthy()
    expect(
      screen.getByRole('navigation', { name: 'Conversations' })
    ).toBeTruthy()
  })

  it('moves with F6 through the app bar, the rail, the list, the conversation and the details', () => {
    render(
      themed(
        <ChatShell
          labels={labels}
          appBar={<header>bar</header>}
          rail={<span>rail</span>}
          start={<span>list</span>}
          main={<span>chat</span>}
          end={<span>details</span>}
        />
      )
    )
    const order = [
      screen.getByTestId('app-bar-region'),
      screen.getByRole('navigation', { name: 'Sections' }),
      screen.getByRole('navigation', { name: 'Conversations' }),
      screen.getByRole('main'),
      screen.getByRole('complementary')
    ]

    order[0]?.focus()
    for (const next of [...order.slice(1), order[0]]) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F6' })
      expect(document.activeElement).toBe(next)
    }
  })

  it('draws neither the app bar nor the rail when it is given none', () => {
    render(themed(<ChatShell labels={labels} main={<span>chat</span>} />))

    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull()
  })
})
