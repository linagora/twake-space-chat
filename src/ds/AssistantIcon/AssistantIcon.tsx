import { useEffect, useRef, useState, type ReactElement } from 'react'

import {
  // eslint-disable-next-line no-restricted-syntax -- the still frame of the animation itself
  Assistant,
  Icon
} from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { prefersReducedMotion } from '../motion'

export function AssistantIcon({ size = 24 }: { size?: number }): ReactElement {
  const box = useRef<HTMLSpanElement>(null)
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
        animation.addEventListener('DOMLoaded', () => {
          setLoaded(true)
          animation.goToAndStop(0, true)
        })
        const target = node.closest('button, a, [role="menuitem"]') ?? node
        const replay = (event: Event): void => {
          if (!still && (event as PointerEvent).pointerType === 'mouse') {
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
  }, [])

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
