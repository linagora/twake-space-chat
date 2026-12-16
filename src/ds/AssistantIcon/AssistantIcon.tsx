// Local design system: the icon of the assistant. It rests on its first frame
// and plays only when a mouse reaches its button (never on a finger or a pen,
// nor with reduced motion). The player loads lazily; the static icon shows
// until it is there.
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
        // The static icon is replaced once the drawing is in the box
        animation.addEventListener('DOMLoaded', () => {
          setLoaded(true)
          animation.goToAndStop(0, true)
        })
        // The button, link or menu item around the icon is what is pointed at
        const target = node.closest('button, a, [role="menuitem"]') ?? node
        const replay = (event: Event): void => {
          if (!still && (event as PointerEvent).pointerType === 'mouse') {
            animation.goToAndPlay(0, true)
          }
        }
        target.addEventListener('pointerenter', replay)
        destroy = () => {
          target.removeEventListener('pointerenter', replay)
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
