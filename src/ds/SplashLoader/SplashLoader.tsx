// Local design system: the loading screen of the Flutter client (white page,
// the Twake Chat animation 176 px in the middle played once, the Twake
// Workplace logo 210 px wide 40 px from the bottom). The player loads
// lazily; the box stays empty until it is there.
import { useEffect, useRef, type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { visuallyHidden } from '../visuallyHidden'

export interface SplashLoaderProps {
  /** What a screen reader says; the screen shows no text, as Flutter's. */
  label: string
  'data-testid'?: string
}

export function SplashLoader({
  label,
  'data-testid': testId
}: SplashLoaderProps): ReactElement {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = box.current
    if (!node) return
    let destroy: (() => void) | undefined
    let gone = false
    void import('lottie-web/build/player/lottie_light').then(
      ({ default: lottie }) => {
        if (gone) return
        const still = window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
        const animation = lottie.loadAnimation({
          container: node,
          renderer: 'svg',
          loop: false,
          autoplay: !still,
          path: '/lottie/lottie-chat.json'
        })
        if (still) {
          animation.addEventListener('DOMLoaded', () => {
            animation.goToAndStop(animation.totalFrames - 1, true)
          })
        }
        destroy = () => {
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
      component="main"
      aria-label={label}
      data-testid={testId}
      sx={{
        position: 'relative',
        height: '100%',
        flex: 1,
        display: 'grid',
        placeItems: 'center',
        bgcolor: 'background.paper'
      }}
    >
      {/* A main landmark takes no other role: the status is its own box */}
      <Box role="status" aria-label={label} sx={visuallyHidden}>
        {label}
      </Box>
      <Box
        ref={box}
        aria-hidden
        data-testid="splash-animation"
        sx={{ width: 176, height: 176 }}
      />
      <Box
        component="img"
        src="/lottie/twake-workplace.png"
        alt=""
        sx={{
          position: 'absolute',
          bottom: 40,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 210,
          height: 'auto'
        }}
      />
    </Box>
  )
}
