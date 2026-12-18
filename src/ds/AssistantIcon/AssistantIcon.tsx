import { type AnimationItem } from 'lottie-web'
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'

import {
  // eslint-disable-next-line no-restricted-syntax -- the still frame of the animation itself
  Assistant,
  Icon
} from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { prefersReducedMotion } from '../motion'

function useStillWhile(
  isStill: boolean,
  animationRef: RefObject<AnimationItem | null>
): RefObject<boolean> {
  const isStillRef = useRef(isStill)
  useEffect(() => {
    isStillRef.current = isStill
    if (isStill) animationRef.current?.goToAndStop(0, true)
  }, [isStill, animationRef])
  return isStillRef
}

function isMouse(event: Event): boolean {
  return (event as PointerEvent).pointerType === 'mouse'
}

export function AssistantIcon({
  size = 24,
  isStill = false
}: {
  size?: number
  isStill?: boolean
}): ReactElement {
  const box = useRef<HTMLSpanElement>(null)
  const animationRef = useRef<AnimationItem>(null)
  const isStillRef = useStillWhile(isStill, animationRef)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const node = box.current
    if (!node) return
    let destroy: (() => void) | undefined
    let gone = false
    void import('lottie-web/build/player/lottie_light').then(
      ({ default: lottie }) => {
        if (gone) return
        const still = prefersReducedMotion()
        const animation = lottie.loadAnimation({
          container: node,
          renderer: 'svg',
          loop: false,
          autoplay: false,
          path: '/lottie/anim-scribe.json'
        })
        animationRef.current = animation
        animation.addEventListener('DOMLoaded', () => {
          setLoaded(true)
          animation.goToAndStop(0, true)
        })
        const target = node.closest('button, a, [role="menuitem"]') ?? node
        const replay = (event: Event): void => {
          if (!still && !isStillRef.current && isMouse(event)) {
            animation.goToAndPlay(0, true)
          }
        }
        const rest = (): void => {
          animation.goToAndStop(0, true)
        }
        target.addEventListener('pointerenter', replay)
        target.addEventListener('pointerleave', rest)
        destroy = () => {
          target.removeEventListener('pointerenter', replay)
          target.removeEventListener('pointerleave', rest)
          animation.destroy()
        }
        return undefined
      }
    )
    return () => {
      gone = true
      destroy?.()
    }
  }, [isStillRef])

  return (
    <Box
      component="span"
      ref={box}
      aria-hidden
      data-testid="assistant-icon"
      sx={{ display: 'inline-flex', flexShrink: 0, width: size, height: size }}
    >
      {loaded ? null : <Icon icon={Assistant} size={size} />}
    </Box>
  )
}
