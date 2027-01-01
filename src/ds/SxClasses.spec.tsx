/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { renderWithTheme } from '@/test/renderWithTheme'

import { SxClasses, sxBy } from './SxClasses'

const LOOK = {
  px: 2,
  color: 'text.secondary',
  typography: 'body2',
  '&:hover': { bgcolor: 'action.hover' }
} as const

const styleOf = (testId: string): string =>
  getComputedStyle(screen.getByTestId(testId)).cssText

describe('SxClasses', () => {
  it('gives the look that the same `sx` gives a Box', () => {
    renderWithTheme(
      <SxClasses>
        {classOf => (
          <>
            <div data-testid="class" className={classOf(LOOK)} />
            <Box data-testid="box" sx={LOOK} />
          </>
        )}
      </SxClasses>
    )

    expect(getComputedStyle(screen.getByTestId('class')).paddingLeft).toContain(
      'spacing'
    )
    expect(styleOf('class')).toBe(styleOf('box'))
  })

  it('reads a constant look once, however many rows wear it', () => {
    let reads = 0
    const look = {
      get display() {
        reads += 1
        return 'flex'
      }
    }
    const row = (key: number): ReactElement => (
      <SxClasses key={key}>
        {classOf => <div className={classOf(look)} />}
      </SxClasses>
    )
    renderWithTheme(<>{[row(1)]}</>)
    const readsOfOne = reads
    reads = 0

    renderWithTheme(<>{[row(1), row(2), row(3)]}</>)

    expect(readsOfOne).toBeGreaterThan(0)
    expect(reads).toBe(readsOfOne)
  })
})

describe('sxBy', () => {
  it('makes one object per set of arguments', () => {
    const look = sxBy((size: number, isBold: boolean) => ({
      width: size,
      fontWeight: isBold ? 700 : 400
    }))

    expect(look(1, true)).toBe(look(1, true))
    expect(look(1, false)).not.toBe(look(1, true))
    expect(look(2, false)).toEqual({ width: 2, fontWeight: 400 })
  })
})
