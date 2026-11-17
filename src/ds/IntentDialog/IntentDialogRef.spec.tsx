/** @jest-environment jsdom */
// Production Sentry: « Maximum update depth exceeded » thrown from a `ref`
// callback, directly under IntentDialog. The box that holds the service takes
// its `ref` from an inline arrow: React detaches it (null) and attaches it
// again on every render of the dialog, and the callers hand a state setter as
// `onContainer`. A re-render of the owner must leave the container alone.
import { act, screen } from '@testing-library/react'
import { useEffect, useState, type ReactElement } from 'react'

import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { IntentDialog } from './IntentDialog'

type Seen = (HTMLDivElement | null)[]

let errors: unknown[]
let consoleError: jest.SpyInstance
beforeEach(() => {
  errors = []
  consoleError = jest.spyOn(console, 'error').mockImplementation((...args) => {
    errors.push(args)
  })
})
afterEach(() => {
  consoleError.mockRestore()
})

const depthErrors = (): unknown[] =>
  errors.filter(e => String(e).includes('Maximum update depth'))

/** The owner as useDrivePicker and MailComposeHost are: the container is state. */
function Owner({
  seen,
  bump,
  usePick = false
}: {
  seen: Seen
  bump: { current: () => void }
  usePick?: boolean
}): ReactElement {
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [tick, setTick] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [isReady, setIsReady] = useState(false)
  bump.current = () => {
    setTick(t => t + 1)
  }
  useEffect(() => {
    if (!usePick || !container) return
    // As the pick Effect: the states it resets, and the ones the service flips
    setError(null)
    setIsReady(false)
    const id = setTimeout(() => {
      setIsReady(true)
      setError('failed')
    }, 0)
    return () => {
      clearTimeout(id)
    }
  }, [usePick, container])
  return (
    <>
      <span data-testid="tick">{tick}</span>
      <IntentDialog
        open
        title="Twake Drive"
        error={error}
        onClose={() => undefined}
        onContainer={element => {
          seen.push(element)
          setContainer(element)
        }}
        closeButton={{ label: 'Close', isShown: !isReady || error !== null }}
      />
    </>
  )
}

describe('IntentDialog container', () => {
  it('hands its box over once, a plain re-render of the dialog does not touch it', () => {
    const onContainer = jest.fn()
    const dialog = (title: string): ReactElement => (
      <IntentDialog
        open
        title={title}
        error={null}
        onClose={() => undefined}
        onContainer={onContainer}
      />
    )
    const { rerender } = renderWithTheme(dialog('Twake Drive'))

    rerender(themed(dialog('Twake Drive')))
    rerender(themed(dialog('Twake Drive')))

    expect(onContainer).toHaveBeenCalledTimes(1)
    expect(onContainer).toHaveBeenCalledWith(screen.getByTestId('drive-picker'))
  })

  it('reaches the owner once, and a re-render of the owner does not detach it', () => {
    const seen: Seen = []
    const bump = { current: () => undefined }
    renderWithTheme(<Owner seen={seen} bump={bump} />)
    const element = screen.getByTestId('drive-picker')
    expect(seen).toEqual([element])

    for (let i = 0; i < 5; i++) {
      act(() => {
        bump.current()
      })
    }

    expect(screen.getByTestId('tick').textContent).toBe('5')
    expect(depthErrors()).toEqual([])
    // never given back as null, then as the same node again
    expect(seen).toEqual([element])
  })

  it('stays settled while the owner flips error and ready state next to it', async () => {
    const seen: Seen = []
    const bump = { current: () => undefined }
    renderWithTheme(<Owner seen={seen} bump={bump} usePick />)
    const element = screen.getByTestId('drive-picker')

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    act(() => {
      bump.current()
    })

    expect(screen.getByRole('alert').textContent).toBe('failed')
    expect(depthErrors()).toEqual([])
    expect(seen).toEqual([element])
  })

  it('gives the container back as null once, when it closes', () => {
    const seen: Seen = []
    const bump = { current: () => undefined }
    const { unmount } = renderWithTheme(<Owner seen={seen} bump={bump} />)
    const element = screen.getByTestId('drive-picker')

    unmount()

    expect(seen).toEqual([element, null])
  })
})
