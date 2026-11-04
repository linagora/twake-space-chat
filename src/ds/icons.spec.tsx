/** @jest-environment jsdom */
import { render } from '@testing-library/react'

import { MoreVert, Videocam, VideocamOff } from './icons'

describe('camera icons', () => {
  const viewBox = (element: React.ReactElement): string | null | undefined =>
    render(element).container.querySelector('svg')?.getAttribute('viewBox')

  it('frame the wide, low camera tighter, on and off alike', () => {
    expect(viewBox(<Videocam />)).toBe('2 2 20 20')
    expect(viewBox(<VideocamOff />)).toBe('2 2 20 20')
    expect(viewBox(<MoreVert />)).toBe('0 0 24 24')
  })
})
