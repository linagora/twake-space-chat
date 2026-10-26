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
    screen.getByText('Contact added.')
    // jsdom matches no media query: read the rule itself
    const css = [...document.styleSheets]
      .flatMap(sheet => [...sheet.cssRules])
      .map(rule => rule.cssText)
      .join('')
    expect(css).toContain('left: 664px')
    main.remove()
  })
})
