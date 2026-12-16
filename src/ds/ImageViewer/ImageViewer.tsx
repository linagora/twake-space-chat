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

import { Icon, Next, Previous } from '@linagora/twake-icons'
import { Box, Dialog } from '@linagora/twake-mui'

import { StepButton } from './StepButton'
import { ViewerHeader } from './ViewerHeader'
import { ViewerMedia } from './ViewerMedia'
import { usePageZoomed, useSwipe } from './useSwipe'

type Step = (input: 'pointer' | 'keyboard') => void

export interface ImageViewerProps {
  /** An avatar keeps the page visible through the dialog backdrop. */
  variant?: 'attachment' | 'avatar'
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
  downloadLabel?: string
  closeLabel: string
  /** What a screen reader says of the loader (« Loading… »). */
  loadingLabel: string
  /** Said in place of an image the browser cannot draw (a TIFF). */
  failedLabel?: string
  onImageError?: (src: string) => void
  onDownload?: () => void
  onClose: () => void
  /** The trigger to restore if the library leaves focus on the page body. */
  returnFocusTo?: RefObject<HTMLElement | null>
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
 * The full-screen viewer of an attachment or avatar.
 *
 * How it works: a full-screen MUI Dialog, dark in both schemes, with the
 * title, download and close above, the arrows on the sides. A video is a
 * native <video> that starts at once (`autoPlay`: the user just asked for
 * it); its compact button hands it to the corner player (D394). While the
 * file downloads (`src` undefined) a loader shows, over the still of a video
 * when it has one, and over the video until its first frame (ViewerMedia).
 *
 * Used by: AvatarPreview, RoomImageViewer, RoomPdfViewer.
 */
export function ImageViewer({
  variant = 'attachment',
  src,
  alt,
  isDocument = false,
  video,
  title,
  downloadLabel,
  closeLabel,
  loadingLabel,
  failedLabel,
  onImageError,
  onDownload,
  onClose,
  returnFocusTo,
  steps
}: ImageViewerProps): ReactElement {
  const { isAvatar, testId, slotProps, mediaFit, disableEnforceFocus } =
    VIEWER_LAYOUT[variant]
  const titleId = useId()
  const player = useRef<HTMLVideoElement>(null)
  // On the document of the dialog, not of the app: inside Twake Space it is
  // drawn on the overlay (D111), whose keys the app never gets
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  useStepKeys(root, steps?.onPrevious, steps?.onNext)
  const zoomed = usePageZoomed()
  const swipe = useSwipe(steps, zoomed)
  const close = (): void => {
    const trigger = returnFocusTo?.current
    onClose()
    if (trigger) restoreLostFocus(trigger)
  }
  return (
    <Dialog
      open
      ref={setRoot}
      onClose={close}
      size="full"
      fullScreen
      disableEnforceFocus={disableEnforceFocus}
      aria-labelledby={titleId}
      data-testid={testId}
      slotProps={slotProps}
      // Dark in both schemes, as the video player: a light picture keeps
      // its edges, on the paper of the light scheme it had none
      data-theme="dark"
    >
      <ViewerHeader
        isAvatar={isAvatar}
        testId={testId}
        titleId={titleId}
        title={title}
        positionLabel={steps?.positionLabel}
        video={src ? video : undefined}
        player={player}
        downloadLabel={downloadLabel}
        onDownload={onDownload}
        closeLabel={closeLabel}
        onClose={close}
      />
      <Box
        data-testid={`${testId}-backdrop`}
        // A click on the blank area closes; the media and the buttons keep theirs
        onClick={event => {
          if (!(event.target as Element).closest('img,video,iframe,button')) {
            close()
          }
        }}
        {...swipe}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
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
            ...mediaFit
          }}
        >
          <ViewerMedia
            src={src}
            alt={alt}
            isDocument={isDocument}
            video={video}
            loadingLabel={loadingLabel}
            failedLabel={failedLabel}
            onImageError={onImageError}
            showUnavailable={isAvatar}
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

const VIEWER_LAYOUT = {
  attachment: {
    isAvatar: false,
    testId: 'image-viewer',
    disableEnforceFocus: undefined,
    slotProps: undefined,
    mediaFit: {
      flex: 1,
      minWidth: 0,
      height: '100%',
      p: 1,
      pb: 'calc(8px + env(safe-area-inset-bottom, 0px))',
      boxSizing: 'border-box'
    }
  },
  avatar: {
    isAvatar: true,
    testId: 'avatar-preview',
    // twake-mui disables focus containment by default.
    disableEnforceFocus: false,
    slotProps: {
      paper: {
        sx: {
          background: 'transparent',
          boxShadow: 'none',
          overflow: 'hidden',
          overscrollBehavior: 'contain'
        }
      }
    },
    mediaFit: {
      width: '90vw',
      // Equal space above and below keeps the image clear of Close.
      height:
        'min(85dvh, calc(100dvh - 96px - 2 * env(safe-area-inset-top, 0px)))'
    }
  }
} as const

/** Preserve the dialog library's focus return, including across frames (D111). */
function restoreLostFocus(trigger: HTMLElement): void {
  const doc = trigger.ownerDocument
  doc.defaultView?.requestAnimationFrame(() => {
    if (doc.hasFocus() && doc.activeElement === doc.body) {
      trigger.focus({ preventScroll: true })
    }
  })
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
