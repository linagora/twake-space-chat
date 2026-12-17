import { useEffect } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { isEmbedded } from '@/app/embedSignIn'
import { START_MARKS, startMarkTime } from '@/app/startMarks'
import { type UiActionEvent } from '@/application/analytics/events'

import { listenRoomOpen } from './roomOpenTiming'

type Measured = Extract<UiActionEvent, { name: 'performance_measured' }>

const ROOM_OPEN_SAMPLE_RATE = 10

export function metricValue(metric: Measured['metric'], value: number): number {
  return Math.round(metric === 'CLS' ? value * 1000 : value)
}

export function isSampled(
  rate: number,
  random: () => number = Math.random
): boolean {
  return random() * rate < 1
}

function readRoomListTimes(): [Measured['metric'], number][] | null {
  const list = startMarkTime(START_MARKS.roomList)
  if (list === undefined) return null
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
