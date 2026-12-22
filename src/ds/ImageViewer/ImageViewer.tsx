import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type RefObject
} from 'react'

import { Cross, Download, Icon, Next, Previous } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { PictureInPicture } from '@/ds/icons'

import { StepButton } from './StepButton'
import { ViewerMedia } from './ViewerMedia'
import { usePageZoomed, useSwipe } from './useSwipe'

type Step = (input: 'pointer' | 'keyboard') => void

export interface ImageViewerProps {
  src: string | null | undefined
  alt: string
  isDocument?: boolean
  video?: {
    unplayableLabel: string | null
    poster: string | null
    compactLabel: string
    onError: (video: HTMLVideoElement) => void
    onCompact: (video: HTMLVideoElement) => void
  }
  title: string
  downloadLabel: string
  closeLabel: string
  loadingLabel: string
  failedLabel?: string
  onDownload: () => void
  onClose: () => void
  steps?: {
    previousLabel: string
    nextLabel: string
    positionLabel: string
    onPrevious: Step | null
    onNext: Step | null
  }
}

export function ImageViewer({
  src,
  alt,
  isDocument = false,
  video,
  title,
  downloadLabel,
  closeLabel,
  loadingLabel,
  failedLabel,
  onDownload,
  onClose,
  steps
}: ImageViewerProps): ReactElement {
  const titleId = useId()
  const player = useRef<HTMLVideoElement>(null)
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  useStepKeys(root, steps?.onPrevious, steps?.onNext)
  const zoomed = usePageZoomed()
  const swipe = useSwipe(steps, zoomed)
  return (
    <Dialog
      open
      ref={setRoot}
      onClose={onClose}
      size="full"
      fullScreen
      aria-labelledby={titleId}
      data-testid="image-viewer"
      data-theme="dark"
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pt: 'calc(8px + env(safe-area-inset-top, 0px))',
          pr: 'calc(8px + env(safe-area-inset-right, 0px))',
          pb: 1,
          pl: 'calc(16px + env(safe-area-inset-left, 0px))'
        }}
      >
        <Typography id={titleId} variant="subtitle1" noWrap sx={{ flex: 1 }}>
          {title}
        </Typography>
        {steps ? (
          <Typography variant="body2" color="text.secondary">
            {steps.positionLabel}
          </Typography>
        ) : null}
        {video && src ? <CompactButton video={video} player={player} /> : null}
        <IconAction
          label={downloadLabel}
          data-testid="image-viewer-download"
          onClick={onDownload}
        >
          <Icon icon={Download} />
        </IconAction>
        <IconAction
          label={closeLabel}
          data-testid="image-viewer-close"
          onClick={onClose}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      <Box
        data-testid="image-viewer-backdrop"
        onClick={event => {
          if (!(event.target as Element).closest('img,video,iframe,button')) {
            onClose()
          }
        }}
        {...swipe}
        sx={{
          display: 'flex',
          alignItems: 'center',
          minHeight: 0,
          flex: 1,
          position: 'relative',
          touchAction: zoomed ? 'auto' : 'pan-y pinch-zoom'
        }}
      >
        {steps ? (
          <StepButton
            label={steps.previousLabel}
            side="left"
            testId="image-viewer-previous"
            onStep={steps.onPrevious}
            icon={<Icon icon={Previous} />}
          />
        ) : null}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            minWidth: 0,
            height: '100%',
            p: 1,
            pb: 'calc(8px + env(safe-area-inset-bottom, 0px))',
            boxSizing: 'border-box'
          }}
        >
          <ViewerMedia
            src={src}
            alt={alt}
            isDocument={isDocument}
            video={video}
            loadingLabel={loadingLabel}
            failedLabel={failedLabel}
            player={player}
          />
        </Box>
        {steps ? (
          <StepButton
            label={steps.nextLabel}
            side="right"
            testId="image-viewer-next"
            onStep={steps.onNext}
            icon={<Icon icon={Next} />}
          />
        ) : null}
      </Box>
    </Dialog>
  )
}

function useStepKeys(
  root: HTMLDivElement | null,
  onPrevious: Step | null | undefined,
  onNext: Step | null | undefined
): void {
  useEffect(() => {
    const doc = root?.ownerDocument
    if (!doc) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.target instanceof HTMLMediaElement) return
      if (event.key === 'ArrowLeft') onPrevious?.('keyboard')
      if (event.key === 'ArrowRight') onNext?.('keyboard')
    }
    doc.addEventListener('keydown', onKey)
    return () => {
      doc.removeEventListener('keydown', onKey)
    }
  }, [root, onPrevious, onNext])
}

function CompactButton({
  video,
  player
}: {
  video: NonNullable<ImageViewerProps['video']>
  player: RefObject<HTMLVideoElement | null>
}): ReactElement | null {
  if (video.unplayableLabel !== null) return null
  return (
    <IconAction
      label={video.compactLabel}
      data-testid="video-viewer-compact"
      onClick={() => {
        if (player.current) video.onCompact(player.current)
      }}
    >
      <Icon icon={PictureInPicture} />
    </IconAction>
  )
}
