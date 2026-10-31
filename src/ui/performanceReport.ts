import { useEffect } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type UiActionEvent } from '@/application/analytics/events'

import { listenRoomOpen } from './roomOpenTiming'

type Measured = Extract<UiActionEvent, { name: 'performance_measured' }>

/** One room opening in this many is reported: it happens all day long. */
export const ROOM_OPEN_SAMPLE_RATE = 10
const ROOM_LIST_MARK = 'twake-chat:room-list'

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
 * Reports, once consent is given, the Web Vitals of the page (the
 * `web-vitals` package, loaded after the first paint), the time to the room
 * list (when the page is hidden) and a sample of the room openings.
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
        sampleRate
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
      const mark = performance.getEntriesByName(ROOM_LIST_MARK)[0]
      if (!mark) return
      isListReported = true
      send('room_list', mark.startTime)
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
