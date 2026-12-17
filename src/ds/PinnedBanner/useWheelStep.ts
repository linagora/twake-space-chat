import { useRef, type WheelEvent } from 'react'

const LINE_PX = 16
const PAGE_PX = 400
const STEP_PX = 40
const MIN_STEP_GAP_MS = 250

function pixelsOf({ deltaY, deltaMode }: WheelEvent): number {
  if (deltaMode === 1) return deltaY * LINE_PX
  return deltaMode === 2 ? deltaY * PAGE_PX : deltaY
}

function isIgnored(event: WheelEvent<HTMLElement>): boolean {
  const { deltaX, deltaY, ctrlKey, currentTarget, target } = event
  return (
    ctrlKey ||
    deltaY === 0 ||
    Math.abs(deltaX) > Math.abs(deltaY) ||
    !currentTarget.contains(target as Node)
  )
}

export function useWheelStep(
  onStep?: (delta: 1 | -1) => void
): ((event: WheelEvent<HTMLElement>) => void) | undefined {
  const sum = useRef(0)
  const lastStep = useRef(-Infinity)
  if (!onStep) return undefined
  return event => {
    const { timeStamp } = event
    if (isIgnored(event)) return
    if (timeStamp - lastStep.current < MIN_STEP_GAP_MS) {
      sum.current = 0
      return
    }
    const pixels = pixelsOf(event)
    if (Math.sign(sum.current) === -Math.sign(pixels)) sum.current = 0
    sum.current += pixels
    if (Math.abs(sum.current) < STEP_PX) return
    const delta = sum.current > 0 ? 1 : -1
    sum.current = 0
    lastStep.current = timeStamp
    onStep(delta)
  }
}
