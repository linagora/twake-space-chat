// Local design system: the image of a message shown large, over the screen,
// with the way to download it. Candidate for twake-ui.
import { useId, type ReactElement } from 'react'

import { Cross, Download, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export interface ImageViewerProps {
  src: string
  alt: string
  /** The name of the file. */
  title: string
  downloadLabel: string
  closeLabel: string
  onDownload: () => void
  onClose: () => void
}

export function ImageViewer({
  src,
  alt,
  title,
  downloadLabel,
  closeLabel,
  onDownload,
  onClose
}: ImageViewerProps): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      onClose={onClose}
      size="large"
      aria-labelledby={titleId}
      data-testid="image-viewer"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, pl: 2 }}>
        <Typography id={titleId} variant="subtitle1" noWrap sx={{ flex: 1 }}>
          {title}
        </Typography>
        <IconAction
          label={downloadLabel}
          data-testid="image-viewer-download"
          onClick={onDownload}
        >
          <Icon icon={Download} />
        </IconAction>
        <IconAction label={closeLabel} onClick={onClose}>
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <Box
        component="img"
        src={src}
        alt={alt}
        sx={{
          display: 'block',
          minHeight: 0,
          maxWidth: '100%',
          maxHeight: '80vh',
          objectFit: 'contain',
          mx: 'auto'
        }}
      />
    </Dialog>
  )
}
