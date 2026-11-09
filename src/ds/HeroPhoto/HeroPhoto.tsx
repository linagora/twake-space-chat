// Local design system: the picture of a person or a room across the top of
// its info, its name on it (Telegram mockup), and the round button that
// shows it so. Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

/**
 * The picture from edge to edge, up to the header; a press or Escape shrinks
 * it.
 *
 * How it works: the picture is one button; it takes the focus once shown
 * (an Effect, to synchronise with the focus of the browser), so that the
 * keyboard that opened it is still in it, and Escape presses it.
 *
 * Used by: PersonHero, InfoPanel, ProfileSettings.
 */
export function HeroPhoto({
  src,
  label,
  onClick,
  children
}: {
  src: string
  /** Names the button: « Show the picture small ». */
  label: string
  onClick: () => void
  /** The name and status, white on the bottom of the picture. */
  children: ReactNode
}): ReactElement {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    button.current?.focus()
  }, [])
  return (
    // Up to the header: the hero has a top padding of 24 px
    <Box sx={{ position: 'relative', mt: -3, aspectRatio: '1' }}>
      <ButtonBase
        ref={button}
        aria-label={label}
        data-testid="info-photo-large"
        onClick={onClick}
        onKeyDown={event => {
          if (event.key === 'Escape') onClick()
        }}
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${JSON.stringify(src)})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      />
      {/* Out of the button: a heading has no place in it. A press goes
          through to the picture */}
      <Box
        sx={{
          position: 'absolute',
          insetInline: 0,
          bottom: 0,
          px: 2,
          pt: 6,
          pb: 2,
          pointerEvents: 'none',
          color: 'common.white',
          background: 'linear-gradient(transparent, rgba(0, 0, 0, 0.6))'
        }}
      >
        {children}
      </Box>
    </Box>
  )
}

/**
 * A round picture that opens it large. `takesFocus`: shown again after the
 * large picture closed, it takes the focus back (an Effect at its mount).
 */
export function PhotoButton({
  label,
  takesFocus = false,
  onClick,
  children
}: {
  label: string
  takesFocus?: boolean
  onClick: () => void
  children: ReactNode
}): ReactElement {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (takesFocus) button.current?.focus()
  }, [takesFocus])
  return (
    <ButtonBase
      ref={button}
      aria-label={label}
      data-testid="info-photo"
      onClick={onClick}
      sx={{ borderRadius: '50%' }}
    >
      {children}
    </ButtonBase>
  )
}
