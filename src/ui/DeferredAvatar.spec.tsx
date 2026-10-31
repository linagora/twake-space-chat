/** @jest-environment jsdom */
import { act, render } from '@testing-library/react'

import { DeferredAvatar } from './DeferredAvatar'

// The picture and the presence start in PersonAvatar: count its mounts
const mockAsked: string[] = []
jest.mock('./PersonAvatar', () => ({
  PersonAvatar: ({ name }: { name: string }) => {
    mockAsked.push(name)
    return <span data-testid="person-avatar">{name}</span>
  }
}))

interface Fake {
  callback: IntersectionObserverCallback
  observed: Set<Element>
  options?: IntersectionObserverInit
}
const fakes: Fake[] = []
const original = globalThis.IntersectionObserver

beforeEach(() => {
  mockAsked.length = 0
  fakes.length = 0
  globalThis.IntersectionObserver = class implements IntersectionObserver {
    readonly root = null
    readonly rootMargin = '0px'
    readonly scrollMargin = '0px'
    readonly thresholds = [0]
    private readonly fake: Fake
    constructor(
      callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit
    ) {
      this.fake = { callback, observed: new Set(), options }
      fakes.push(this.fake)
    }
    observe(el: Element): void {
      this.fake.observed.add(el)
    }
    unobserve(el: Element): void {
      this.fake.observed.delete(el)
    }
    disconnect(): void {
      this.fake.observed.clear()
    }
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  }
})
afterEach(() => {
  globalThis.IntersectionObserver = original
})

const see = (el: Element): void => {
  act(() => {
    fakes[0]?.callback(
      [{ isIntersecting: true, target: el } as IntersectionObserverEntry],
      {} as IntersectionObserver
    )
  })
}

describe('DeferredAvatar', () => {
  it('asks nothing for 500 rows, then only for the ones near the view', () => {
    const { container } = render(
      <>
        {Array.from({ length: 500 }, (_, i) => (
          <DeferredAvatar
            key={i}
            name={`room ${String(i)}`}
            mxcUrl="mxc://a/b"
            size={48}
          />
        ))}
      </>
    )
    expect(mockAsked).toHaveLength(0)
    expect(fakes).toHaveLength(1) // one observer for the whole list
    expect(fakes[0]?.options?.rootMargin).toBe('100% 0px')

    const rows = container.querySelectorAll(':scope > div')
    for (const row of Array.from(rows).slice(0, 3)) see(row)
    expect(mockAsked).toEqual(['room 0', 'room 1', 'room 2'])
    // Once near, it stays: seen again, no second mount, no longer watched
    expect(fakes[0]?.observed.size).toBe(497)
  })

  it('draws the assistant at once and the initials while waiting', () => {
    const { getByText } = render(
      <>
        <DeferredAvatar name="Bot" mxcUrl={null} size={48} isAssistant />
        <DeferredAvatar name="Zoe Far" mxcUrl="mxc://a/b" size={48} />
      </>
    )
    expect(mockAsked).toEqual(['Bot'])
    expect(getByText('ZF')).toBeTruthy()
  })

  it('starts at once without IntersectionObserver', () => {
    ;(globalThis as { IntersectionObserver?: unknown }).IntersectionObserver =
      undefined
    render(<DeferredAvatar name="A" mxcUrl="mxc://a/b" size={48} />)
    expect(mockAsked).toEqual(['A'])
  })
})
