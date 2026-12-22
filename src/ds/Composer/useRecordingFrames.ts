import { useEffect, useRef, type RefObject } from 'react'

import { BAR_GAP, BAR_STEP_MS, barsThatFit, drawWaveform } from './drawWaveform'

const ATTACK = 0.22
const RELEASE = 0.07
const CALM_LEVEL = 0.45

const scaleOf = (element: HTMLElement | null, scale: number): void => {
  if (element) element.style.transform = `scale(${String(scale)})`
}

function addBars(
  bars: number[],
  last: number,
  now: number,
  level: number,
  width: number
): number {
  const room = barsThatFit(width)
  // A tab asleep for minutes must not add thousands of bars at once.
  let at = Math.max(last, now - BAR_STEP_MS * room)
  while (now - at >= BAR_STEP_MS) {
    at += BAR_STEP_MS
    bars.push(level)
  }
  bars.splice(0, bars.length - room)
  return at
}

export function useRecordingFrames(
  refs: {
    canvas: RefObject<HTMLCanvasElement | null>
    wide: RefObject<HTMLElement | null>
    narrow: RefObject<HTMLElement | null>
  },
  readLevel: () => number,
  isReduced: boolean
): void {
  // Read by the loop, which must not restart (and lose its bars) when the
  // bar renders again each second with a new closure.
  const latest = useRef({ readLevel, isReduced })
  useEffect(() => {
    latest.current = { readLevel, isReduced }
  })

  useEffect(() => {
    const canvas = refs.canvas.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    const bars: number[] = []
    let level = 0
    let last: number | null = null
    let frame = 0
    const tick = (now: number): void => {
      frame = requestAnimationFrame(tick)
      const target = latest.current.readLevel()
      const isCalm = latest.current.isReduced
      last = addBars(bars, last ?? now, now, target, canvas.clientWidth)
      level += (target - level) * (target > level ? ATTACK : RELEASE)
      if (context) {
        const shift = isCalm ? 0 : ((now - last) / BAR_STEP_MS) * BAR_GAP
        drawWaveform(canvas, context, bars, shift)
      }
      const shown = isCalm ? CALM_LEVEL : level
      scaleOf(refs.wide.current, 1.12 + shown * 0.85)
      scaleOf(refs.narrow.current, 1.05 + shown * 0.38)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [refs.canvas, refs.wide, refs.narrow])
}
