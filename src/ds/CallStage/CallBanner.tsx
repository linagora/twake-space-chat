import { type ReactElement, type ReactNode } from 'react'

import { Alert, Box, Typography, useTheme } from '@linagora/twake-mui'

import { rem } from '@/ds/rem'

export interface CallBannerCaption {
  id: string
  text: string
}

export function CallBanner({
  recordingLabel,
  captionsLabel,
  captions,
  error
}: {
  recordingLabel: string | null
  captionsLabel: string
  captions: readonly CallBannerCaption[]
  error: ReactNode
}): ReactElement | null {
  const theme = useTheme()
  if (!recordingLabel && captions.length === 0 && !error) return null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      {recordingLabel ? (
        <Typography
          role="status"
          aria-live="assertive"
          data-testid="call-recording"
          variant="body2"
          sx={{
            alignSelf: 'flex-start',
            px: 1,
            py: 0.25,
            borderRadius: 1,
            fontWeight: 600,
            color: theme.palette.common.white,
            backgroundColor: theme.palette.error.main
          }}
        >
          ● {recordingLabel}
        </Typography>
      ) : null}
      {captions.length > 0 ? (
        <Box
          component="p"
          aria-live="polite"
          aria-label={captionsLabel}
          data-testid="call-captions"
          sx={{ m: 0, fontSize: rem(14), lineHeight: 1.4 }}
        >
          {captions.map(caption => (
            <Box component="span" key={caption.id} sx={{ display: 'block' }}>
              {caption.text}
            </Box>
          ))}
        </Box>
      ) : null}
      {error ? (
        <Alert
          severity="error"
          variant="filled"
          role="alert"
          data-testid="call-error"
        >
          {error}
        </Alert>
      ) : null}
    </Box>
  )
}
