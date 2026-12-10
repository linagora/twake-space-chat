/** @jest-environment jsdom */
import { render } from '@testing-library/react'

import {
  TASKS_GREEN,
  gradientsOf,
  paintsWithOwnGradient
} from '@/test/tasksAppIcon'

import { MoreVert, TasksApp, Videocam, VideocamOff } from './icons'

describe('camera icons', () => {
  const viewBox = (element: React.ReactElement): string | null | undefined =>
    render(element).container.querySelector('svg')?.getAttribute('viewBox')

  it('frame the wide, low camera tighter, on and off alike', () => {
    expect(viewBox(<Videocam />)).toBe('2 2 20 20')
    expect(viewBox(<VideocamOff />)).toBe('2 2 20 20')
    expect(viewBox(<MoreVert />)).toBe('0 0 24 24')
  })
})

describe('the Twake Tasks app icon', () => {
  it('is a rounded square filled with the green gradient of Twake Tasks', () => {
    const { container } = render(<TasksApp />)

    expect(paintsWithOwnGradient(container, TASKS_GREEN)).toBe(true)
  })

  it('gives two icons shown at once distinct gradient ids, each defined in its own svg', () => {
    const a = render(<TasksApp />).container
    const b = render(<TasksApp />).container

    expect(gradientsOf(a)[0]?.id).not.toBe(gradientsOf(b)[0]?.id)
    expect(paintsWithOwnGradient(a, TASKS_GREEN)).toBe(true)
    expect(paintsWithOwnGradient(b, TASKS_GREEN)).toBe(true)
  })
})
