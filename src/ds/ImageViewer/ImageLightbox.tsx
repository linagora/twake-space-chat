import { useId, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { Loading } from '@/ds/Loading/Loading'
import { visuallyHidden } from '@/ds/visuallyHidden'

import { ViewerImage } from './ViewerMedia'

/** A single image over a dimmed page, using the attachment viewer's image fit. */
export function ImageLightbox({
  src,
  alt,
  title,
  closeLabel,
  loadingLabel,
  failedLabel,
  onClose
}: {
  src: string | null | undefined
  alt: string
  title: string
  closeLabel: string
  loadingLabel: string
  failedLabel: string
  onClose: () => void
}): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      fullScreen
      size="full"
      disableEnforceFocus={false}
      aria-labelledby={titleId}
      onClose={onClose}
      data-testid="image-viewer"
      data-theme="dark"
      slotProps={{
        backdrop: { sx: { '&&': { backgroundColor: 'rgba(0, 0, 0, 0.75)' } } },
        paper: {
          sx: {
            background: 'transparent',
            boxShadow: 'none',
            overflow: 'hidden',
            overscrollBehavior: 'contain'
          }
        }
      }}
    >
      <Typography id={titleId} sx={visuallyHidden}>
        {title}
      </Typography>
      <Box
        sx={{
          position: 'absolute',
          zIndex: 1,
          top: 'calc(8px + env(safe-area-inset-top, 0px))',
          right: 'calc(8px + env(safe-area-inset-right, 0px))',
          pointerEvents: 'none'
        }}
      >
        <IconAction
          label={closeLabel}
          data-testid="image-viewer-close"
          onClick={onClose}
          sx={{ color: 'common.white', pointerEvents: 'auto' }}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <Box
        data-testid="image-viewer-backdrop"
        onClick={event => {
          if (!(event.target as Element).closest('img')) onClose()
        }}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flex: 1,
          minHeight: 0
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '90vw',
            // Equal space above and below keeps the image clear of Close.
            height:
              'min(85dvh, calc(100dvh - 96px - 2 * env(safe-area-inset-top, 0px)))'
          }}
        >
          {src ? (
            <ViewerImage
              key={src}
              src={src}
              alt={alt}
              failedLabel={failedLabel}
            />
          ) : src === undefined ? (
            <Loading label={loadingLabel} />
          ) : (
            <Typography>{failedLabel}</Typography>
          )}
        </Box>
      </Box>
    </Dialog>
  )
}
