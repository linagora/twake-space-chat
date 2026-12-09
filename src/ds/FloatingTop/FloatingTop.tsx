// Local design system: what sits above a conversation and takes no room.
// Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

// Blur radii (px) of the stacked layers, from the faintest to the strongest
const BLURS = [1, 2, 4, 8, 16]
const STEP = 100 / (BLURS.length + 1)

// Each layer shows in a band of the height, fading in and out; the strongest
// stays on up to the top, so the blur grows smoothly with no visible cut
function layerMask(i: number): string {
  const at = (n: number): string => String(n * STEP) + '%'
  const from = `transparent ${at(i)}, #000 ${at(i + 1)}`
  const to =
    i === BLURS.length - 1
      ? '#000 100%'
      : `#000 ${at(i + 2)}, transparent ${at(i + 3)}`
  return `linear-gradient(to top, ${from}, ${to})`
}

/**
 * What sits above a conversation, taking no room: it floats over the top of
 * the list that scrolls under it, and tells its height.
 *
 * How it works: a box of height 0 in the column holds the content, placed
 * with `position: absolute`; a `ResizeObserver` reports the height of the
 * content (the header and the bars under it) to `onHeight`, which the list
 * uses for its top padding. Used by: ChatPaneTop.
 */
export function FloatingTop({
  onHeight,
  children
}: {
  onHeight: (height: number) => void
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  const content = useRef<HTMLDivElement>(null)
  const told = useRef(onHeight)
  told.current = onHeight
  useEffect(() => {
    const element = content.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      // Put away (display none): its height is no news
      if (element.offsetHeight > 0) told.current(element.offsetHeight)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  return (
    <Box sx={{ height: 0, position: 'relative', zIndex: 1 }}>
      <Box
        ref={content}
        data-testid="floating-top"
        sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      >
        {/* Progressive blur (D916): stacked backdrop-filter layers, each
            masked to a band, so text goes from blurred to sharp with no cut;
            it reaches 32 px under the header and takes no pointer */}
        <Box
          aria-hidden
          data-testid="floating-blur"
          sx={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: '-32px',
            zIndex: -1,
            pointerEvents: 'none'
          }}
        >
          {BLURS.map((blur, i) => (
            <Box
              key={blur}
              data-testid="floating-blur-layer"
              sx={{
                position: 'absolute',
                inset: 0,
                backdropFilter: `blur(${String(blur)}px)`,
                WebkitBackdropFilter: `blur(${String(blur)}px)`,
                maskImage: layerMask(i),
                WebkitMaskImage: layerMask(i)
              }}
            />
          ))}
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `linear-gradient(${theme.alpha(theme.vars.palette.background.default, 0.55)}, ${theme.alpha(theme.vars.palette.background.default, 0)})`
            }}
          />
        </Box>
        {children}
      </Box>
    </Box>
  )
}

/**
 * The bars under a floating header, on an opaque paper so the messages
 * scrolling under do not show through them.
 *
 * How it works: `:empty` hides the band when none of its bars renders (React
 * leaves no node for a component that returns null). Used by: ChatPaneTop.
 */
export function FloatingBars({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="floating-bars"
      sx={{ bgcolor: 'background.paper', '&:empty': { display: 'none' } }}
    >
      {children}
    </Box>
  )
}
