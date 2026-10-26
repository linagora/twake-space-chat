/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PaneSnackbar } from './PaneSnackbar'

beforeAll(() => {
  global.ResizeObserver = class {
    observe = jest.fn()
    disconnect = jest.fn()
    unobserve = jest.fn()
  }
})

describe('PaneSnackbar', () => {
  it('is centred on the main pane, not on the window', () => {
    const main = document.createElement('main')
    main.id = 'conversation'
    main.getBoundingClientRect = () => ({ left: 364, width: 600 }) as DOMRect
    document.body.append(main)
    renderWithTheme(<PaneSnackbar open message="Contact added." />)
    const root = screen.getByText('Contact added.').closest('.MuiSnackbar-root')
    expect(getComputedStyle(root ?? document.body).left).toBe('664px')
    main.remove()
  })
})
