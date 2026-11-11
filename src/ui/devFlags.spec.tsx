/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

import type * as DevFlags from './devFlags'

// The module keeps a session fallback (blocked storage): a fresh copy per test
// keeps that state from leaking between tests. React stays the same instance.
let useDevFlag: typeof DevFlags.useDevFlag
let useDevReveal: typeof DevFlags.useDevReveal
const react: unknown = jest.requireActual('react')
beforeEach(() => {
  jest.isolateModules(() => {
    jest.doMock('react', () => react)
    ;({ useDevFlag, useDevReveal } = jest.requireActual('./devFlags'))
  })
})

/*
 * Need of 2026-11-11 (Clément): the flag « Meet call in an iframe » (plan of
 * D656) is a per-device switch of the hidden Development section of the
 * Settings. One exported access, `useDevFlag('meetIframe')`, returns
 * `[isOn, setOn]`. Stored in localStorage under `twake-chat.dev.meetIframe`.
 */

function Reader({ id }: { id: string }): ReactElement {
  const [on] = useDevFlag('meetIframe')
  return <p data-testid={id}>{on ? 'on' : 'off'}</p>
}

function Switcher(): ReactElement {
  const [on, setOn] = useDevFlag('meetIframe')
  return (
    <button
      type="button"
      onClick={() => {
        setOn(!on)
      }}
    >
      flip
    </button>
  )
}

describe('useDevFlag', () => {
  beforeEach(() => {
    localStorage.clear()
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is off by default', () => {
    render(<Reader id="a" />)

    expect(screen.getByTestId('a').textContent).toBe('off')
  })

  it('reads the choice kept on this device', () => {
    localStorage.setItem('twake-chat.dev.meetIframe', 'true')
    render(<Reader id="a" />)

    expect(screen.getByTestId('a').textContent).toBe('on')
  })

  it('keeps the choice for the next load of the page', () => {
    render(
      <>
        <Reader id="a" />
        <Switcher />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'flip' }))

    expect(screen.getByTestId('a').textContent).toBe('on')
    expect(localStorage.getItem('twake-chat.dev.meetIframe')).toBe('true')
  })

  it('updates the other components that read it, without a reload', () => {
    render(
      <>
        <Reader id="a" />
        <Reader id="b" />
        <Switcher />
      </>
    )
    expect(screen.getByTestId('b').textContent).toBe('off')

    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('on')
    expect(screen.getByTestId('b').textContent).toBe('on')

    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('b').textContent).toBe('off')
  })

  it('does not crash when the storage is unavailable, and stays off', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })

    expect(() => {
      render(
        <>
          <Reader id="a" />
          <Switcher />
        </>
      )
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'flip' }))
      })
    }).not.toThrow()
  })

  describe('where the storage is blocked (private window)', () => {
    beforeEach(() => {
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('denied')
      })
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('denied')
      })
    })

    it('still flips for the session, in every component that reads it', () => {
      render(
        <>
          <Reader id="a" />
          <Reader id="b" />
          <Switcher />
        </>
      )
      fireEvent.click(screen.getByRole('button', { name: 'flip' }))

      expect(screen.getByTestId('a').textContent).toBe('on')
      expect(screen.getByTestId('b').textContent).toBe('on')

      fireEvent.click(screen.getByRole('button', { name: 'flip' }))
      expect(screen.getByTestId('a').textContent).toBe('off')
    })

    it('reveals the Development section after 10 clicks on the version line', () => {
      function Reveal(): ReactElement {
        const { revealed, onVersionClick } = useDevReveal()
        return (
          <button
            type="button"
            onClick={() => {
              onVersionClick()
            }}
          >
            {revealed ? 'shown' : 'hidden'}
          </button>
        )
      }
      render(<Reveal />)
      for (let i = 0; i < 9; i += 1) {
        fireEvent.click(screen.getByRole('button'))
      }
      expect(screen.getByRole('button').textContent).toBe('hidden')

      fireEvent.click(screen.getByRole('button'))
      expect(screen.getByRole('button').textContent).toBe('shown')
    })
  })
})

/*
 * Need (Clément, 2026-11-11): the switch must work for the session wherever
 * the storage refuses a write (full quota, Safari private window) even when
 * reading still works and answers null.
 */
describe('where the storage can be read but not written', () => {
  beforeEach(() => {
    localStorage.clear()
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  function Reveal(): ReactElement {
    const { revealed, onVersionClick } = useDevReveal()
    return (
      <button
        type="button"
        onClick={() => {
          onVersionClick()
        }}
      >
        {revealed ? 'shown' : 'hidden'}
      </button>
    )
  }

  it('flips for the session in every component, and a second click turns it off', () => {
    render(
      <>
        <Reader id="a" />
        <Reader id="b" />
        <Switcher />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('on')
    expect(screen.getByTestId('b').textContent).toBe('on')

    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('off')
    expect(screen.getByTestId('b').textContent).toBe('off')
  })

  it('reveals the Development section after 10 clicks on the version line', () => {
    render(<Reveal />)
    for (let i = 0; i < 9; i += 1) {
      fireEvent.click(screen.getByRole('button'))
    }
    expect(screen.getByRole('button').textContent).toBe('hidden')

    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('button').textContent).toBe('shown')
  })
})

/*
 * Need (Clément, 2026-11-11): when a write is refused (full quota) the choice
 * of the session wins over the stale value already stored; once a write
 * succeeds again, the storage is the truth again (and other tabs are followed).
 */
describe('where a value is already stored and the storage then refuses a write', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('twake-chat.dev.meetIframe', 'true')
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('turns the switch off for every component despite the stored « true »', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    render(
      <>
        <Reader id="a" />
        <Reader id="b" />
        <Switcher />
      </>
    )
    expect(screen.getByTestId('a').textContent).toBe('on')

    fireEvent.click(screen.getByRole('button', { name: 'flip' }))

    expect(screen.getByTestId('a').textContent).toBe('off')
    expect(screen.getByTestId('b').textContent).toBe('off')
  })

  it('goes back to the storage once a write succeeds, and follows other tabs', () => {
    const setItem = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
    render(
      <>
        <Reader id="a" />
        <Switcher />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('off')

    setItem.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('on')
    expect(localStorage.getItem('twake-chat.dev.meetIframe')).toBe('true')

    // Session value dropped: another tab's change is followed
    localStorage.setItem('twake-chat.dev.meetIframe', 'false')
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'twake-chat.dev.meetIframe',
          newValue: 'false'
        })
      )
    })
    expect(screen.getByTestId('a').textContent).toBe('off')
  })
})

/*
 * Need: where the storage works, it is the truth (it outlives the page and is
 * shared with the other tabs); the session fallback never overrides it.
 */
describe('where the storage works', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('reads a written choice back from the storage, not from the session', () => {
    render(
      <>
        <Reader id="a" />
        <Switcher />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'flip' }))
    expect(screen.getByTestId('a').textContent).toBe('on')

    // Changed behind the page's back (devtools, another script), then re-read.
    localStorage.setItem('twake-chat.dev.meetIframe', 'false')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage'))
    })

    expect(screen.getByTestId('a').textContent).toBe('off')
  })

  it('follows a change made in another tab', () => {
    render(<Reader id="a" />)
    expect(screen.getByTestId('a').textContent).toBe('off')

    localStorage.setItem('twake-chat.dev.meetIframe', 'true')
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'twake-chat.dev.meetIframe',
          newValue: 'true'
        })
      )
    })

    expect(screen.getByTestId('a').textContent).toBe('on')
  })
})

/*
 * Need (Clément, 2026-11-11): 10 clicks on the version line less than 3 s apart
 * reveal the Development section; a longer pause, or any other section,
 * starts the count again.
 */
describe('useDevReveal timing', () => {
  let now = 1_000_000
  beforeEach(() => {
    localStorage.clear()
    now = 1_000_000
    jest.spyOn(Date, 'now').mockImplementation(() => now)
  })
  afterEach(() => {
    jest.restoreAllMocks()
  })

  function Reveal(): ReactElement {
    const { revealed, onVersionClick, onSelect } = useDevReveal()
    return (
      <>
        <p data-testid="state">{revealed ? 'shown' : 'hidden'}</p>
        <button
          type="button"
          onClick={() => {
            onVersionClick()
          }}
        >
          about
        </button>
        <button
          type="button"
          onClick={() => {
            onSelect('account')
          }}
        >
          other
        </button>
      </>
    )
  }

  function clickAbout(times: number, pauseMs: number): void {
    for (let i = 0; i < times; i += 1) {
      now += pauseMs
      fireEvent.click(screen.getByRole('button', { name: 'about' }))
    }
  }

  it('counts a pause of exactly 3 s as still in time', () => {
    render(<Reveal />)
    clickAbout(10, 3000)

    expect(screen.getByTestId('state').textContent).toBe('shown')
  })

  it('counts the first click as one, whatever the clock reads', () => {
    now = 0
    render(<Reveal />)
    clickAbout(9, 100)

    expect(screen.getByTestId('state').textContent).toBe('hidden')
  })

  it('starts again after a pause longer than 3 s', () => {
    render(<Reveal />)
    clickAbout(9, 100)
    clickAbout(1, 3001)
    expect(screen.getByTestId('state').textContent).toBe('hidden')

    clickAbout(8, 100)
    expect(screen.getByTestId('state').textContent).toBe('hidden')
    clickAbout(1, 100)
    expect(screen.getByTestId('state').textContent).toBe('shown')
  })

  it('starts again when a section of the list is chosen in between', () => {
    render(<Reveal />)
    clickAbout(9, 100)
    now += 100
    fireEvent.click(screen.getByRole('button', { name: 'other' }))
    clickAbout(9, 100)

    expect(screen.getByTestId('state').textContent).toBe('hidden')
    clickAbout(1, 100)
    expect(screen.getByTestId('state').textContent).toBe('shown')
  })

  it('never reveals from section choices alone, whatever their number', () => {
    function Choose(): ReactElement {
      const { revealed, onSelect } = useDevReveal()
      return (
        <button
          type="button"
          onClick={() => {
            onSelect('about')
          }}
        >
          {revealed ? 'shown' : 'hidden'}
        </button>
      )
    }
    render(<Choose />)
    for (let i = 0; i < 12; i += 1) {
      now += 100
      fireEvent.click(screen.getByRole('button'))
    }

    expect(screen.getByRole('button').textContent).toBe('hidden')
  })

  it('keeps the section revealed for the next load', () => {
    render(<Reveal />)
    clickAbout(10, 100)

    expect(localStorage.getItem('twake-chat.dev.revealed')).toBe('true')
  })
})
