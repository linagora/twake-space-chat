// Local design system: the image of a message shown large, over the screen,
// with the way to download it; a PDF too, in the viewer of the browser, and
// a video, played here (D587). Candidate for twake-ui.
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
  /** Undefined while it downloads; null when it cannot be shown. */
  src: string | null | undefined
  alt: string
  /** A PDF, shown by the browser in a frame, not an image. */
  isDocument?: boolean
  /** A video, played here with its controls; absent for an image or a PDF. */
  video?: {
    /** Null while it can play; else why it cannot, said in its place. */
    unplayableLabel: string | null
    /** Its still (a blob URL), shown before its first frame; null if none. */
    poster: string | null
    compactLabel: string
    /** The browser cannot play `src` (a codec it lacks, a failed stream). */
    onError: (video: HTMLVideoElement) => void
    /** Hands the video, where it is now, to the corner player. */
    onCompact: (video: HTMLVideoElement) => void
  }
  /** The name of the file. */
  title: string
  downloadLabel: string
  closeLabel: string
  /** What a screen reader says of the loader (« Loading… »). */
  loadingLabel: string
  /** Said in place of an image the browser cannot draw (a TIFF). */
  failedLabel?: string
  onDownload: () => void
  onClose: () => void
  /** The way through the images: absent when there is only one. */
  steps?: {
    previousLabel: string
    nextLabel: string
    /** « 2 / 5 ». */
    positionLabel: string
    /** Null at the first image. */
    onPrevious: Step | null
    /** Null at the last image. */
    onNext: Step | null
  }
}

/**
 * The full-screen viewer of an attachment: an image, a PDF or a video.
 *
 * How it works: a full-screen MUI Dialog, dark in both schemes, with the
 * title, download and close above, the arrows on the sides. A video is a
 * native <video> that starts at once (`autoPlay`: the user just asked for
 * it); its compact button hands it to the corner player (D394). While the
 * file downloads (`src` undefined) a loader shows, over the still of a video
 * when it has one, and over the video until its first frame (ViewerMedia).
 *
 * Used by: RoomImageViewer, RoomPdfViewer.
 */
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
  // On the document of the dialog, not of the app: inside Twake Space it is
  // drawn on the overlay (D111), whose keys the app never gets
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
      // Dark in both schemes, as the video player: a light picture keeps
      // its edges, on the paper of the light scheme it had none
      data-theme="dark"
    >
      {/* Clear of the notch and of the rounded corners (D634) */}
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
        // A click on the blank area closes; the media and the buttons keep theirs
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
          // The arrows lie over the picture on a touch screen
          position: 'relative',
          // A horizontal swipe steps (useSwipe); a pinch stays the browser's.
          // Zoomed, one finger pans the page: no restriction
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

/** ← and → step through the attachments, on the document of the dialog. */
function useStepKeys(
  root: HTMLDivElement | null,
  onPrevious: Step | null | undefined,
  onNext: Step | null | undefined
): void {
  useEffect(() => {
    const doc = root?.ownerDocument
    if (!doc) return
    const onKey = (event: KeyboardEvent): void => {
      // The arrows of a focused <video> seek in it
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

/** Hands a video that plays to the corner player (D394). */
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
