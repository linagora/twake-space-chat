/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { isolatesText } from '@/test/isolatesText'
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

// Emil skills audit (break-ui, report E #5), asked by Clément, 2026-11-09:
// the name of a room in Arabic, cut by the ellipsis, loses its end, never
// its start (D632).
describe('PaneHeader, a title written right to left', () => {
  it('takes its direction from its words', () => {
    const name = 'نور الهدى عبد الرحمن — فريق المبيعات'
    renderWithTheme(<PaneHeader title={name} />)

    expect(screen.getByRole('heading', { name })).toBeTruthy()
    expect(isolatesText(name)).toBe(true)
  })
})
