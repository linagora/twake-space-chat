/** @jest-environment jsdom */
import { renderHook } from '@testing-library/react'

import { type ChatApp } from '@/app/createChatApp'

import {
  isSampled,
  metricValue,
  usePerformanceReport
} from './performanceReport'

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

  const measured = (metric: string, value: number): object => ({
    name: 'performance_measured',
    metric,
    value,
    sampleRate: 1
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
  })

  it('sends the three durations with the time to the room list when the page is hidden', () => {
    renderHook(() => {
      usePerformanceReport(app, true)
    })
    expect(sent).toEqual([])

    becomes('hidden')

    expect(new Set(sent)).toEqual(new Set(ALL_FOUR))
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
