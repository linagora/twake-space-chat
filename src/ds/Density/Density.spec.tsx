/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DensityProvider, useDense } from './Density'

function Probe(): ReactElement {
  return <p>{useDense() ? 'dense' : 'airy'}</p>
}

describe('useDense', () => {
  it('is airy by default, dense in compact on a wide screen', () => {
    renderWithTheme(<Probe />)
    expect(screen.getByText('airy')).toBeTruthy()
    renderWithTheme(
      <DensityProvider compact>
        <Probe />
      </DensityProvider>
    )
    expect(screen.getByText('dense')).toBeTruthy()
  })
})
