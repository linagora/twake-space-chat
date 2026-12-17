import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

export function HeroPhoto({
  src,
  label,
  onClick,
  children
}: {
  src: string
  label: string
  onClick: () => void
  children: ReactNode
}): ReactElement {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    button.current?.focus()
  }, [])
  return (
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
