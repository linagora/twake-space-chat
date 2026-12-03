import { useRef, type WheelEvent } from 'react'

/** One line of a wheel in lines (Firefox) is about this many pixels. */
const LINE_PX = 16
/** A page of a wheel in pages is about this many pixels. */
const PAGE_PX = 400
/** Pixels added up to make one step: a notch of a mouse is 100, 3 lines 48. */
const STEP_PX = 40
/** No second step before this time: the inertia of a trackpad goes on. */
const MIN_STEP_GAP_MS = 250

/** The vertical delta of a wheel in pixels, whatever its `deltaMode`. */
function pixelsOf({ deltaY, deltaMode }: WheelEvent): number {
  if (deltaMode === 1) return deltaY * LINE_PX
  return deltaMode === 2 ? deltaY * PAGE_PX : deltaY
}

/** Zoom, a mostly horizontal wheel, or one inside a portal of the bar. */
function isIgnored(event: WheelEvent<HTMLElement>): boolean {
  const { deltaX, deltaY, ctrlKey, currentTarget, target } = event
  return (
    ctrlKey ||
    deltaY === 0 ||
    Math.abs(deltaX) > Math.abs(deltaY) ||
    !currentTarget.contains(target as Node)
  )
}

/**
 * The handler of a wheel that steps through a list: `onStep(+1)` going down,
 * `onStep(-1)` going up. Without `onStep` there is no handler.
 *
 * How it works: the vertical deltas are brought to pixels (`deltaMode`) and
 * added up in a ref (a wheel fires at a high rate: nothing renders unless a
 * step happens) until they make one step. A change of direction starts the
 * sum again; what comes within `MIN_STEP_GAP_MS` of a step is thrown away, so
 * there is at most one step per gap: a fast gesture does not race through the
 * list, but inertia that outlasts the gap gives further steps. Ctrl + wheel
 * (zoom), a mostly horizontal wheel, and a wheel inside a portal of the bar
 * (its quick menu, whose React events bubble to it) do nothing. Times are the
 * `timeStamp` of the events. The three constants are tuned by hand.
 * Used by: PinnedBanner.
 */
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
    // A change of direction forgets what was added up
    if (Math.sign(sum.current) === -Math.sign(pixels)) sum.current = 0
    sum.current += pixels
    if (Math.abs(sum.current) < STEP_PX) return
    const delta = sum.current > 0 ? 1 : -1
    sum.current = 0
    lastStep.current = timeStamp
    onStep(delta)
  }
}
