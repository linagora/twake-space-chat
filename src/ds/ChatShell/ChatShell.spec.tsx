/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { itShowsItsBarWhileScrolling } from '@/test/barShownOnScroll'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ChatShell } from './ChatShell'

const labels = {
  start: 'Conversations',
  main: 'Conversation',
  end: 'Details',
  bottomBar: 'Sections'
}

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get(this: HTMLElement) {
      return this.parentNode
    }
  })
})

describe('ChatShell', () => {
  it('gives the app bar the one banner and the bottom bar a navigation of its own', () => {
    renderWithTheme(
      <ChatShell
        labels={labels}
        appBar={<header>bar</header>}
        bottomBar={<span>rail</span>}
        start={<span>list</span>}
        main={<span>chat</span>}
      />
    )

    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeTruthy()
    expect(
      screen.getByRole('navigation', { name: 'Conversations' })
    ).toBeTruthy()
  })

  it('moves with F6 through the app bar, the list, the bottom bar, the conversation and the details', () => {
    renderWithTheme(
      <ChatShell
        labels={labels}
        appBar={<header>bar</header>}
        bottomBar={<span>rail</span>}
        start={<span>list</span>}
        main={<span>chat</span>}
        end={<span>details</span>}
      />
    )
    const order = [
      screen.getByTestId('app-bar-region'),
      screen.getByRole('navigation', { name: 'Conversations' }),
      screen.getByRole('navigation', { name: 'Sections' }),
      screen.getByRole('main'),
      screen.getByRole('complementary')
    ]

    order[0]?.focus()
    for (const next of [...order.slice(1), order[0]]) {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'F6' })
      expect(document.activeElement).toBe(next)
    }
  })

  itShowsItsBarWhileScrolling(() => {
    renderWithTheme(
      <ChatShell
        labels={labels}
        start={<span>list</span>}
        main={<span>chat</span>}
        end={<span>details</span>}
      />
    )
    return screen.getByRole('complementary', { name: 'Details' })
  })

  it('does not mark the pane of the list as scrolling', () => {
    renderWithTheme(
      <ChatShell
        labels={labels}
        start={<span>list</span>}
        main={<span>chat</span>}
        end={<span>details</span>}
      />
    )
    const start = screen.getByRole('navigation', { name: 'Conversations' })

    fireEvent.scroll(start)

    expect(start.hasAttribute('data-scrolling')).toBe(false)
  })

  it('draws neither the app bar nor the bottom bar when it is given none', () => {
    renderWithTheme(<ChatShell labels={labels} main={<span>chat</span>} />)

    expect(screen.queryByRole('banner')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull()
  })
})
