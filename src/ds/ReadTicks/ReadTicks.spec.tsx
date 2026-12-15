/** @jest-environment jsdom */
// The clock of a message on its way (Clément, 2026-12-15) is smaller than the
// ticks: 12 px, the ticks stay 16 px.
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { ReadTicks } from './ReadTicks'

const iconSize = (): [string | null, string | null] => {
  const svg = screen.getByRole('img').querySelector('svg')
  return [
    svg?.getAttribute('width') ?? null,
    svg?.getAttribute('height') ?? null
  ]
}

describe('ReadTicks icon size', () => {
  it('the sending clock is 12 px wide and high', () => {
    renderWithTheme(<ReadTicks isRead={false} isSending label="Sending…" />)
    expect(iconSize()).toEqual(['12', '12'])
  })

  it('the sent tick stays 16 px', () => {
    renderWithTheme(<ReadTicks isRead={false} label="Sent" />)
    expect(iconSize()).toEqual(['16', '16'])
  })

  it('the read ticks stay 16 px', () => {
    renderWithTheme(<ReadTicks isRead label="Read" />)
    expect(iconSize()).toEqual(['16', '16'])
  })
})
