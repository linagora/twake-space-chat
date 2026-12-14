/** @jest-environment jsdom */
import { renderHook } from '@testing-library/react'

import { type ChatApp } from '@/app/createChatApp'

import {
  isSampled,
  metricValue,
  usePerformanceReport
} from './performanceReport'
import { markRoomOpenShown, markRoomOpenStart } from './roomOpenTiming'

describe('performance report helpers', () => {
  it('sends the layout shift score times 1000 and times rounded', () => {
    expect(metricValue('CLS', 0.1234)).toBe(123)
    expect(metricValue('LCP', 1234.6)).toBe(1235)
  })

  it('samples one in `rate`', () => {
    expect(isSampled(10, () => 0.05)).toBe(true)
    expect(isSampled(10, () => 0.5)).toBe(false)
    expect(isSampled(1, () => 0.99)).toBe(true)
  })
})

// `room_list` has a p75 of 6 s in production and nothing said where the time
// goes: the start of the accounts, the wait for the Twake SSO (D511) or the
// first rooms of the sync. Three durations that add up to it say so
describe('the time to the room list, split in three', () => {
  const ACCOUNTS_STARTED = 'twake-chat:accounts-started'
  const SESSION_READY = 'twake-chat:session-ready'
  const ROOM_LIST = 'twake-chat:room-list'

  // The marks of the page, in ms from the start of the navigation
  let marks: Record<string, number> = {}
  let sent: unknown[] = []
  const app: ChatApp = {
    ...({} as ChatApp),
    tracking: {
      ...({} as ChatApp['tracking']),
      trackUiAction: event => {
        sent.push(event)
      }
    }
  }

  const measured = (
    metric: string,
    value: number,
    isEmbedded = false
  ): object => ({
    name: 'performance_measured',
    metric,
    value,
    sampleRate: 1,
    isEmbedded
  })
  const becomes = (visibility: DocumentVisibilityState): void => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: visibility
    })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  // Compared as sets: the order of the events of one moment means nothing
  const ALL_FOUR = [
    measured('room_list', 6000),
    measured('accounts_start', 1200),
    measured('sso_wait', 3000),
    measured('first_rooms', 1800)
  ]

  beforeEach(() => {
    sent = []
    marks = {
      [ACCOUNTS_STARTED]: 1200,
      [SESSION_READY]: 4200,
      [ROOM_LIST]: 6000
    }
    // jsdom lacks the User Timing
    Object.assign(performance, {
      getEntriesByName: (name: string) => {
        const startTime = marks[name]
        return startTime === undefined ? [] : [{ name, startTime }]
      }
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    Reflect.deleteProperty(performance, 'getEntriesByName')
    window.history.pushState({}, '', '/')
  })

  it('sends the three durations with the time to the room list when the page is hidden', () => {
    renderHook(() => {
      usePerformanceReport(app, true)
    })
    expect(sent).toEqual([])

    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set(ALL_FOUR))
  })

  // Framed pages may load hidden: their times would spoil the figure of Chat
  // opened alone, so every measure says which of the two it comes from
  it('says every measure comes from a framed page when Chat is framed', () => {
    window.history.pushState({}, '', '/embed/rooms/!room:example.org')
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    becomes('hidden')

    expect(new Set(sent)).toEqual(
      new Set([
        measured('room_list', 6000, true),
        measured('accounts_start', 1200, true),
        measured('sso_wait', 3000, true),
        measured('first_rooms', 1800, true)
      ])
    )
  })

  it('sends them once, however often the page is hidden', () => {
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    becomes('hidden')
    becomes('visible')
    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set(ALL_FOUR))
  })

  it('sends nothing without the consent, and all of them once it is given', () => {
    const { rerender } = renderHook(
      ({ isGranted }) => {
        usePerformanceReport(app, isGranted)
      },
      { initialProps: { isGranted: false } }
    )
    becomes('hidden')
    expect(sent).toEqual([])

    becomes('visible')
    rerender({ isGranted: true })
    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set(ALL_FOUR))
  })

  it('waits for the room list: a page hidden before it sends nothing yet', () => {
    marks = { [ACCOUNTS_STARTED]: 1200, [SESSION_READY]: 4200 }
    renderHook(() => {
      usePerformanceReport(app, true)
    })
    becomes('hidden')
    expect(sent).toEqual([])

    becomes('visible')
    marks[ROOM_LIST] = 6000
    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set(ALL_FOUR))
  })

  it('says no wait as zero', () => {
    marks = {
      [ACCOUNTS_STARTED]: 1200,
      [SESSION_READY]: 1200,
      [ROOM_LIST]: 1200
    }
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    becomes('hidden')

    expect(new Set(sent)).toEqual(
      new Set([
        measured('room_list', 1200),
        measured('accounts_start', 1200),
        measured('sso_wait', 0),
        measured('first_rooms', 0)
      ])
    )
  })

  it.each<[string, Record<string, number>]>([
    [
      'the accounts-started mark is missing',
      { [SESSION_READY]: 4200, [ROOM_LIST]: 6000 }
    ],
    [
      'the session-ready mark is missing',
      { [ACCOUNTS_STARTED]: 1200, [ROOM_LIST]: 6000 }
    ],
    ['both marks are missing', { [ROOM_LIST]: 6000 }],
    [
      'the session was ready after the room list',
      { [ACCOUNTS_STARTED]: 1200, [SESSION_READY]: 6001, [ROOM_LIST]: 6000 }
    ],
    [
      'the accounts started after the room list',
      { [ACCOUNTS_STARTED]: 6001, [SESSION_READY]: 4200, [ROOM_LIST]: 6000 }
    ]
  ])('sends the time to the room list alone when %s', (_case, pageMarks) => {
    marks = pageMarks
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set([measured('room_list', 6000)]))
  })
})

// The page measures a speed once consent is given (docs/analytics.md,
// `performance_measured`): one room opening in ten, and the Web Vitals
describe('the room openings and the Web Vitals', () => {
  type Observer = (metric: { name: string; value: number }) => void
  const observers: Record<string, Observer> = {}
  let sent: unknown[] = []
  let duration = 0
  const app: ChatApp = {
    ...({} as ChatApp),
    tracking: {
      ...({} as ChatApp['tracking']),
      trackUiAction: event => {
        sent.push(event)
      }
    }
  }

  const openRoom = (roomId: string): void => {
    markRoomOpenStart(roomId)
    markRoomOpenShown(roomId)
  }

  beforeEach(() => {
    sent = []
    duration = 250
    jest.useFakeTimers()
    // jsdom lacks the User Timing
    Object.assign(performance, {
      mark: jest.fn(),
      clearMarks: jest.fn(),
      clearMeasures: jest.fn(),
      measure: jest.fn(() => ({ duration }))
    })
  })
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    window.history.pushState({}, '', '/')
    for (const key of ['mark', 'clearMarks', 'clearMeasures', 'measure']) {
      Reflect.deleteProperty(performance, key)
    }
  })

  it('sends one room opening in ten, with its sample rate', () => {
    const random = jest.spyOn(Math, 'random')
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    random.mockReturnValue(0.05)
    openRoom('room-sampled')
    random.mockReturnValue(0.5)
    openRoom('room-skipped')

    expect(sent).toEqual([
      {
        name: 'performance_measured',
        metric: 'room_open',
        value: 250,
        sampleRate: 10,
        isEmbedded: false
      }
    ])
  })

  it('says a room opening comes from a framed page when Chat is framed', () => {
    window.history.pushState({}, '', '/embed/rooms/!room:example.org')
    jest.spyOn(Math, 'random').mockReturnValue(0.05)
    renderHook(() => {
      usePerformanceReport(app, true)
    })

    openRoom('room-framed')

    expect(sent).toEqual([
      {
        name: 'performance_measured',
        metric: 'room_open',
        value: 250,
        sampleRate: 10,
        isEmbedded: true
      }
    ])
  })

  it('sends no room opening without the consent', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.05)
    renderHook(() => {
      usePerformanceReport(app, false)
    })

    openRoom('room-without-consent')

    expect(sent).toEqual([])
  })

  describe('with the Web Vitals', () => {
    beforeAll(() => {
      jest.doMock('web-vitals', () => {
        const observe = (name: string) => (cb: Observer) => {
          observers[name] = cb
        }
        return {
          onINP: observe('INP'),
          onLCP: observe('LCP'),
          onCLS: observe('CLS'),
          onFCP: observe('FCP'),
          onTTFB: observe('TTFB')
        }
      })
    })
    afterAll(() => {
      jest.dontMock('web-vitals')
    })
    beforeEach(() => {
      for (const key of Object.keys(observers))
        Reflect.deleteProperty(observers, key)
    })

    // The dynamic import answers on a later tick
    const afterFirstPaint = async (): Promise<void> => {
      await jest.advanceTimersByTimeAsync(2000)
    }

    it('observes them after the first paint, not before', async () => {
      renderHook(() => {
        usePerformanceReport(app, true)
      })

      await jest.advanceTimersByTimeAsync(1999)
      expect(Object.keys(observers)).toEqual([])

      await afterFirstPaint()
      expect(Object.keys(observers).sort()).toEqual([
        'CLS',
        'FCP',
        'INP',
        'LCP',
        'TTFB'
      ])
    })

    it('sends each as it is measured, the layout shift times 1000', async () => {
      renderHook(() => {
        usePerformanceReport(app, true)
      })
      await afterFirstPaint()

      observers.LCP?.({ name: 'LCP', value: 1234.6 })
      observers.CLS?.({ name: 'CLS', value: 0.1234 })

      expect(sent).toEqual([
        {
          name: 'performance_measured',
          metric: 'LCP',
          value: 1235,
          sampleRate: 1,
          isEmbedded: false
        },
        {
          name: 'performance_measured',
          metric: 'CLS',
          value: 123,
          sampleRate: 1,
          isEmbedded: false
        }
      ])
    })

    it('says a Web Vital comes from a framed page when Chat is framed', async () => {
      window.history.pushState({}, '', '/embed/rooms/!room:example.org')
      renderHook(() => {
        usePerformanceReport(app, true)
      })
      await afterFirstPaint()

      observers.FCP?.({ name: 'FCP', value: 800 })

      expect(sent).toEqual([
        {
          name: 'performance_measured',
          metric: 'FCP',
          value: 800,
          sampleRate: 1,
          isEmbedded: true
        }
      ])
    })

    it('observes nothing when the page goes before the first paint', async () => {
      const { unmount } = renderHook(() => {
        usePerformanceReport(app, true)
      })

      unmount()
      await afterFirstPaint()

      expect(Object.keys(observers)).toEqual([])
    })

    it('observes nothing when the page goes while the vitals load', async () => {
      const { unmount } = renderHook(() => {
        usePerformanceReport(app, true)
      })

      jest.advanceTimersByTime(2000)
      unmount()
      await jest.advanceTimersByTimeAsync(0)

      expect(Object.keys(observers)).toEqual([])
    })

    it('observes nothing without the consent', async () => {
      renderHook(() => {
        usePerformanceReport(app, false)
      })

      await afterFirstPaint()

      expect(Object.keys(observers)).toEqual([])
    })
  })
})
