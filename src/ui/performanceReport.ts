import { useEffect } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { isEmbedded } from '@/app/embedSignIn'
import { START_MARKS, startMarkTime } from '@/app/startMarks'
import { type UiActionEvent } from '@/application/analytics/events'

import { listenRoomOpen } from './roomOpenTiming'

type Measured = Extract<UiActionEvent, { name: 'performance_measured' }>

/** One room opening in this many is reported: it happens all day long. */
const ROOM_OPEN_SAMPLE_RATE = 10

/** A score is unitless: CLS is sent times 1000, the others in milliseconds. */
export function metricValue(metric: Measured['metric'], value: number): number {
  return Math.round(metric === 'CLS' ? value * 1000 : value)
}

export function isSampled(
  rate: number,
  random: () => number = Math.random
): boolean {
  return random() * rate < 1
}

/**
 * The time to the room list and the three durations it is made of, in ms;
 * null while the list is not shown. The list alone when a mark is missing or
 * out of order (rooms shown before the session was ready): the durations
 * would not add up to it.
 */
function readRoomListTimes(): [Measured['metric'], number][] | null {
  const list = startMarkTime(START_MARKS.roomList)
  if (list === undefined) return null
  // A missing mark is NaN, which no comparison accepts
  const started = startMarkTime(START_MARKS.accountsStarted) ?? NaN
  const ready = startMarkTime(START_MARKS.sessionReady) ?? NaN
  if (!(started <= ready && ready <= list)) return [['room_list', list]]
  return [
    ['room_list', list],
    ['accounts_start', started],
    ['sso_wait', ready - started],
    ['first_rooms', list - ready]
  ]
}

/**
 * Reports, once consent is given, the Web Vitals of the page (the
 * `web-vitals` package, loaded after the first paint), the time to the room
 * list and its three parts (when the page is hidden) and a sample of the room
 * openings.
 */
export function usePerformanceReport(app: ChatApp, isGranted: boolean): void {
  useEffect(() => {
    if (!isGranted) return
    const send = (
      metric: Measured['metric'],
      value: number,
      sampleRate = 1
    ): void => {
      app.tracking.trackUiAction({
        name: 'performance_measured',
        metric,
        value: metricValue(metric, value),
        sampleRate,
        isEmbedded: isEmbedded()
      })
    }
    let isStopped = false
    const load = async (): Promise<void> => {
      const vitals = await import('web-vitals')
      if (isStopped) return
      for (const observe of [
        vitals.onINP,
        vitals.onLCP,
        vitals.onCLS,
        vitals.onFCP,
        vitals.onTTFB
      ]) {
        observe(({ name, value }) => {
          send(name, value)
        })
      }
    }
    // After the first paint, never in its way
    const timer = window.setTimeout(() => {
      void load()
    }, 2000)
    let isListReported = false
    const onHidden = (): void => {
      if (document.visibilityState !== 'hidden' || isListReported) return
      const times = readRoomListTimes()
      if (!times) return
      isListReported = true
      for (const [metric, value] of times) send(metric, value)
    }
    document.addEventListener('visibilitychange', onHidden)
    listenRoomOpen(durationMs => {
      if (isSampled(ROOM_OPEN_SAMPLE_RATE)) {
        send('room_open', durationMs, ROOM_OPEN_SAMPLE_RATE)
      }
    })
    return () => {
      isStopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onHidden)
      listenRoomOpen(null)
    }
  }, [app, isGranted])
}
