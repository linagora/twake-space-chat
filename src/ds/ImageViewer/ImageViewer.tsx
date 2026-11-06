// Local design system: the image of a message shown large, over the screen,
// with the way to download it; a PDF too, in the viewer of the browser, and
// a video, played here (D587). Candidate for twake-ui.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'

import { Cross, Download, Icon, Next, Previous } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { PictureInPicture } from '@/ds/icons'

type Step = (input: 'pointer' | 'keyboard') => void

export interface ImageViewerProps {
  /** Null while it loads, or when it cannot be shown. */
  src: string | null
  alt: string
  /** A PDF, shown by the browser in a frame, not an image. */
  isDocument?: boolean
  /** A video, played here with its controls; absent for an image or a PDF. */
  video?: {
    /** Null while it can play; else why it cannot, said in its place. */
    unplayableLabel: string | null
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
 * it); its compact button hands it to the corner player (D394).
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
        {video && src ? <CompactButton video={video} player={player} /> : null}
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
        {steps ? (
          <StepButton
            label={steps.previousLabel}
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
            boxSizing: 'border-box'
          }}
        >
          <ViewerMedia
            src={src}
            alt={alt}
            isDocument={isDocument}
            video={video}
            player={player}
          />
        </Box>
        {steps ? (
          <StepButton
            label={steps.nextLabel}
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

/**
 * An arrow of the viewer. Disabled at an end with aria-disabled, not
 * `disabled`: a button that loses the focus drops it on the body, out of
 * the dialog, whose Escape then no longer closes it.
 */
function StepButton({
  label,
  testId,
  onStep,
  icon
}: {
  label: string
  testId: string
  onStep: Step | null
  icon: ReactNode
}): ReactElement {
  return (
    <IconAction
      label={label}
      data-testid={testId}
      aria-disabled={!onStep}
      sx={onStep ? undefined : { opacity: 0.38 }}
      onClick={() => {
        onStep?.('pointer')
      }}
    >
      {icon}
    </IconAction>
  )
}

const FIT = {
  display: 'block',
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain'
} as const

/** What the viewer shows: the video, the PDF, the image, or why not. */
function ViewerMedia({
  src,
  alt,
  isDocument,
  video,
  player
}: Pick<ImageViewerProps, 'src' | 'alt' | 'video'> & {
  isDocument: boolean
  player: RefObject<HTMLVideoElement | null>
}): ReactElement | null {
  if (video?.unplayableLabel) {
    return (
      <Typography sx={{ textAlign: 'center' }}>
        {video.unplayableLabel}
      </Typography>
    )
  }
  if (!src) return null
  if (video) {
    return (
      <Box
        component="video"
        ref={player}
        src={src}
        controls
        autoPlay
        playsInline
        aria-label={alt}
        onError={event => {
          video.onError(event.currentTarget)
        }}
        sx={FIT}
      />
    )
  }
  if (isDocument) {
    // No sandbox: the browser shows no PDF in a sandboxed frame
    return (
      <Box
        component="iframe"
        src={src}
        title={alt}
        data-testid="pdf-viewer-frame"
        sx={{ width: '100%', height: '100%', border: 0 }}
      />
    )
  }
  return <Box component="img" src={src} alt={alt} sx={FIT} />
}
