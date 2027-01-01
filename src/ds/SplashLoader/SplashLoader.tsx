import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Box, keyframes, Typography } from '@linagora/twake-mui'

import { visuallyHidden } from '../visuallyHidden'

export interface SplashLoaderProps {
  label: string
  isLabelShown?: boolean
  /** Without the animation, for a screen about to give way. */
  isStill?: boolean
  'data-testid'?: string
}

// The words of public/index.html, at the same place and the same time (D969)
const LABEL_AFTER_MS = 1000
const appear = keyframes({ from: { visibility: 'hidden' } })

function ShownLabel({ label }: { label: string }): ReactElement {
  const [delay] = useState(() =>
    Math.max(0, LABEL_AFTER_MS - performance.now())
  )
  return (
    <Typography
      role="status"
      aria-label={label}
      variant="body2"
      component="p"
      sx={{
        position: 'absolute',
        top: 'calc(50% + 96px)',
        left: 16,
        right: 16,
        textAlign: 'center',
        animation: `${appear} 0s ${String(delay)}ms backwards`
      }}
    >
      {label}
    </Typography>
  )
}

export function SplashLoader({
  label,
  isLabelShown = false,
  isStill = false,
  'data-testid': testId
}: SplashLoaderProps): ReactElement {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = box.current
    if (!node || isStill) return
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
  }, [isStill])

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
      {isLabelShown ? (
        <ShownLabel label={label} />
      ) : (
        <Box role="status" aria-label={label} sx={visuallyHidden}>
          {label}
        </Box>
      )}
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
          height: 'auto',
          '@media (max-height: 400px)': isLabelShown ? { display: 'none' } : {}
        }}
      />
    </Box>
  )
}
