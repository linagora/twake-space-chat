/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { PaneHeader } from './PaneHeader'

describe('PaneHeader', () => {
  it('keeps a hidden title to one pixel: it never widens what scrolls', () => {
    renderWithTheme(<PaneHeader title="Room info" isTitleHidden />)

    // The heading sits in a row of marks, in the box that hides them
    const box = screen.getByRole('heading', { name: 'Room info' }).parentElement
      ?.parentElement
    expect(box && getComputedStyle(box).width).toBe('1px')
  })
})
