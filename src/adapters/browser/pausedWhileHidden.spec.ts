import { type Presence } from '@/application/ports/Presence'

import {
  type FocusWindow,
  pausedWhileHidden,
  type VisiblePage
} from './pausedWhileHidden'

function makePage(): VisiblePage &
  FocusWindow & {
    setHidden: (hidden: boolean) => void
    setFocused: (focused: boolean) => void
  } {
  const listeners: { type: string; listener: () => void }[] = []
  const fire = (type: string): void => {
    for (const entry of listeners.filter(each => each.type === type)) {
      entry.listener()
    }
  }
  let focused = true
  const page = {
    hidden: false,
    hasFocus: () => focused,
    addEventListener: (type: string, listener: () => void) => {
      listeners.push({ type, listener })
    },
    removeEventListener: (type: string, listener: () => void) => {
      const index = listeners.findIndex(
        each => each.type === type && each.listener === listener
      )
      if (index >= 0) listeners.splice(index, 1)
    },
    setHidden: (hidden: boolean) => {
      page.hidden = hidden
      fire('visibilitychange')
    },
    setFocused: (value: boolean) => {
      focused = value
      fire(value ? 'focus' : 'blur')
    }
  }
  return page
}

function makeInner(): {
  inner: Presence
  listening: () => number
  focused: () => number
  shown: () => number
  /** Every watch of a person: the arguments of the call. */
  watches: unknown[][]
} {
  let listening = 0
  let focused = 0
  let shown = 0
  const watches: unknown[][] = []
  const inner: Presence = {
    fetchStatus: () => Promise.resolve(null),
    fetchPresence: () => Promise.resolve(null),
    saveStatus: () => Promise.resolve({ ok: true }),
    savePreset: () => Promise.resolve({ ok: true }),
    syncDoNotDisturb: () => Promise.resolve(),
    subscribeShown: (...watch: unknown[]) => {
      watches.push(watch)
      shown += 1
      return () => {
        shown -= 1
      }
    },
    subscribeFocus: () => {
      focused += 1
      return () => {
        focused -= 1
      }
    },
    subscribe: () => {
      listening += 1
      return () => {
        listening -= 1
      }
    }
  }
  return {
    inner,
    listening: () => listening,
    focused: () => focused,
    shown: () => shown,
    watches
  }
}

describe('pausedWhileHidden', () => {
  it('tells the presence whether the page has the focus, while listening', () => {
    const { inner, focused } = makeInner()
    const page = makePage()
    const unsubscribe = pausedWhileHidden(inner, page, page).subscribe(
      () => undefined
    )
    expect(focused()).toBe(1)
    page.setFocused(false)
    expect(focused()).toBe(0)
    page.setFocused(true)
    expect(focused()).toBe(1)
    unsubscribe()
    expect(focused()).toBe(0)
  })

  it('listens only while the page is visible', () => {
    const { inner, listening } = makeInner()
    const page = makePage()
    const unsubscribe = pausedWhileHidden(inner, page, page).subscribe(
      () => undefined
    )
    expect(listening()).toBe(1)
    page.setHidden(true)
    expect(listening()).toBe(0)
    page.setHidden(false)
    expect(listening()).toBe(1)
    unsubscribe()
    expect(listening()).toBe(0)
  })

  it('shows no one to the presence while the page is hidden', () => {
    const { inner, shown } = makeInner()
    const page = makePage()
    const unshow = pausedWhileHidden(inner, page, page).subscribeShown(
      '@bob:localhost'
    )
    expect(shown()).toBe(1)
    page.setHidden(true)
    expect(shown()).toBe(0)
    page.setHidden(false)
    expect(shown()).toBe(1)
    unshow()
    expect(shown()).toBe(0)
  })

  // #1297, D761: typed here until the port takes the option
  it('passes on that a person is watched as a priority, when visible again too', () => {
    const { inner, watches } = makeInner()
    const page = makePage()
    const paused = pausedWhileHidden(inner, page, page)
    const show: (
      userId: string,
      options?: { priority?: boolean }
    ) => () => void = paused.subscribeShown.bind(paused)

    show('@bob:localhost', { priority: true })
    page.setHidden(true)
    page.setHidden(false)

    expect(watches).toEqual([
      ['@bob:localhost', { priority: true }],
      ['@bob:localhost', { priority: true }]
    ])
  })
})
