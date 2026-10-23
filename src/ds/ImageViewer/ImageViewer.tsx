// Local design system: the image of a message shown large, over the screen,
// with the way to download it; a PDF too, in the viewer of the browser.
// Candidate for twake-ui.
import { useEffect, useId, useState, type ReactElement } from 'react'

import { Cross, Download, Icon, Next, Previous } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export interface ImageViewerProps {
  /** Null while it loads, or when it cannot be shown. */
  src: string | null
  alt: string
  /** A PDF, shown by the browser in a frame, not an image. */
  isDocument?: boolean
  /** The name of the file. */
  title: string
  downloadLabel: string
  closeLabel: string
  onDownload: () => void
  onClose: () => void
  /** The way through the images: absent when there is only one. */
  steps?: {
    previousLabel: string
    nextLabel: string
    /** « 2 / 5 ». */
    positionLabel: string
    /** Null at the first image. */
    onPrevious: ((input: 'pointer' | 'keyboard') => void) | null
    /** Null at the last image. */
    onNext: ((input: 'pointer' | 'keyboard') => void) | null
  }
}

export function ImageViewer({
  src,
  alt,
  isDocument = false,
  title,
  downloadLabel,
  closeLabel,
  onDownload,
  onClose,
  steps
}: ImageViewerProps): ReactElement {
  const titleId = useId()
  const onPrevious = steps?.onPrevious
  const onNext = steps?.onNext
  // On the document of the dialog, not of the app: inside Twake Space it is
  // drawn on the overlay (D111), whose keys the app never gets
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    const doc = root?.ownerDocument
    if (!doc) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowLeft') onPrevious?.('keyboard')
      if (event.key === 'ArrowRight') onNext?.('keyboard')
    }
    doc.addEventListener('keydown', onKey)
    return () => {
      doc.removeEventListener('keydown', onKey)
    }
  }, [root, onPrevious, onNext])
  return (
    <Dialog
      open
      ref={setRoot}
      onClose={onClose}
      size="full"
      fullScreen
      aria-labelledby={titleId}
      data-testid="image-viewer"
      // Dark in both schemes, as the video player: a light picture keeps
      // its edges, on the paper of the light scheme it had none
      data-theme="dark"
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, pl: 2 }}>
        <Typography id={titleId} variant="subtitle1" noWrap sx={{ flex: 1 }}>
          {title}
        </Typography>
        {steps ? (
          <Typography variant="body2" color="text.secondary">
            {steps.positionLabel}
          </Typography>
        ) : null}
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
        sx={{ display: 'flex', alignItems: 'center', minHeight: 0, flex: 1 }}
      >
        {/* Disabled at an end with aria-disabled, not `disabled`: a button
            that loses the focus drops it on the body, out of the dialog,
            whose Escape then no longer closes it */}
        {steps ? (
          <IconAction
            label={steps.previousLabel}
            data-testid="image-viewer-previous"
            aria-disabled={!steps.onPrevious}
            sx={steps.onPrevious ? undefined : { opacity: 0.38 }}
            onClick={() => {
              steps.onPrevious?.('pointer')
            }}
          >
            <Icon icon={Previous} />
          </IconAction>
        ) : null}
        {/* Centred both ways, whole, never enlarged past its own size: as
            a flex item, the image stretched to the width and a small one
            was blown up blurry */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            minWidth: 0,
            height: '100%',
            p: 1,
            boxSizing: 'border-box'
          }}
        >
          {src && isDocument ? (
            // No sandbox: the browser shows no PDF in a sandboxed frame
            <Box
              component="iframe"
              src={src}
              title={alt}
              data-testid="pdf-viewer-frame"
              sx={{ width: '100%', height: '100%', border: 0 }}
            />
          ) : src ? (
            <Box
              component="img"
              src={src}
              alt={alt}
              sx={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: '100%',
                objectFit: 'contain'
              }}
            />
          ) : null}
        </Box>
        {steps ? (
          <IconAction
            label={steps.nextLabel}
            data-testid="image-viewer-next"
            aria-disabled={!steps.onNext}
            sx={steps.onNext ? undefined : { opacity: 0.38 }}
            onClick={() => {
              steps.onNext?.('pointer')
            }}
          >
            <Icon icon={Next} />
          </IconAction>
        ) : null}
      </Box>
    </Dialog>
  )
}
