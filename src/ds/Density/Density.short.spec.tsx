/** @jest-environment jsdom */
// Short screen mode (need of 2026-12-02): a wide screen that is not tall, with
// a mouse, `(min-width: 769px) and (max-height: 700px) and (pointer: fine)`.
// One context, read like `useDense`: `useShort()`.
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { stubScreen } from '@/test/shortScreen'

import { DensityProvider, useDense, useShort } from './Density'

function Probe(): ReactElement {
  return (
    <p>
      {useShort() ? 'short' : 'tall'} {useDense() ? 'dense' : 'airy'}
    </p>
  )
}

describe('useShort', () => {
  it('is true under the provider on a short screen, compact or not', () => {
    stubScreen(true)
    renderWithTheme(
      <>
        <DensityProvider compact={false}>
          <Probe />
        </DensityProvider>
        <DensityProvider compact>
          <Probe />
        </DensityProvider>
      </>
    )
    expect(screen.getByText('short airy')).toBeTruthy()
    expect(screen.getByText('short dense')).toBeTruthy()
  })

  it('is false on a normal screen, compact or not', () => {
    stubScreen(false)
    renderWithTheme(
      <>
        <DensityProvider compact={false}>
          <Probe />
        </DensityProvider>
        <DensityProvider compact>
          <Probe />
        </DensityProvider>
      </>
    )
    expect(screen.getByText('tall airy')).toBeTruthy()
    expect(screen.getByText('tall dense')).toBeTruthy()
  })

  it('is false without a provider, even on a short screen', () => {
    stubScreen(true)
    renderWithTheme(<Probe />)
    expect(screen.getByText('tall airy')).toBeTruthy()
  })

  it('asks the one query of the mode, whatever the spaces in it', () => {
    const asked: string[] = []
    window.matchMedia = ((query: string) => {
      asked.push(query.replace(/\s+/g, ''))
      return {
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined
      }
    }) as never
    renderWithTheme(
      <DensityProvider compact={false}>
        <Probe />
      </DensityProvider>
    )
    expect(asked).toContain(
      '(min-width:769px)and(max-height:700px)and(pointer:fine)'
    )
  })
})
