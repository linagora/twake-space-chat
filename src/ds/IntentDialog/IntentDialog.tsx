// Local design system: the dialog that holds the picker of Twake Drive, an
// iframe another script puts in it (cozy-interapp, D36), or another intent
// (the composer of Twake Mail, D65, the forms of Twake Calendar, D672, and of
// Twake Tasks). The
// service draws its own title, and its close button once ready. Candidate
// for twake-ui.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Box,
  CircularProgress,
  Dialog,
  useBreakpoints
} from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export interface IntentDialogProps {
  open: boolean
  /** Names the dialog and its iframe for screen readers. */
  title: string
  /** Shown over the picker when it cannot be opened or gives no file. */
  error: string | null
  onClose: () => void
  /** Where the picker goes, once the dialog is shown. */
  onContainer: (element: HTMLDivElement | null) => void
  /**
   * A progress bar of that name, centred over the box: while Chat prepares
   * what it asks the service for (the attendees of a meeting), or while the
   * service loads (the form of Twake Tasks, or the skeleton drawn over it).
   * Clicks go through it to the service: one that asks to sign in never says
   * it is ready.
   */
  loadingLabel?: string
  /**
   * Drawn over the service while it loads (the skeleton of the Drive
   * picker), under the close button; the box of the service is busy. It
   * takes the clicks: the service is not reachable until it goes.
   */
  placeholder?: ReactNode
  /**
   * Prefix of its test ids: another intent in the same dialog. A closed
   * set, so that no caller names it after a service, a file or a person.
   */
  name?: 'drive' | 'mail-compose' | 'meeting' | 'task'
  /**
   * Only the service closes it (« Save & close » of Twake Mail): a click
   * beside it or Escape would drop what is being written.
   */
  isClosedByService?: boolean
  /**
   * The close button of the dialog, over the service: while it loads, on an
   * error, or when it asks for it. Absent: the service has the only one.
   * `isOverSkeleton`: the placeholder draws a grey cross that does nothing
   * (the skeleton of Twake Calendar); the button then covers it exactly,
   * opaque, so that one cross shows.
   */
  closeButton?: { label: string; isShown: boolean; isOverSkeleton?: boolean }
}

// Size of the box of the service until it asks for another: 900 × 800, as
// the dialog of Drive; the form of Twake Calendar is 570 × 680, the width
// it asks for by `resize`.
const DEFAULT_SIZE = { width: 900, height: 800 }
const MEETING_SIZE = { width: 570, height: 680 }

export function IntentDialog({
  open,
  title,
  error,
  onClose,
  onContainer,
  name = 'drive',
  isClosedByService = false,
  closeButton,
  loadingLabel,
  placeholder
}: IntentDialogProps): ReactElement {
  const { width, height } = name === 'meeting' ? MEETING_SIZE : DEFAULT_SIZE
  const container = useRef<HTMLDivElement | null>(null)
  // The ref callback below has one identity, so React calls it only when the
  // box mounts and unmounts, not on every render (`onContainer` is a state
  // setter in the callers: « Maximum update depth exceeded » otherwise).
  // `latestOnContainer` holds the `onContainer` of the last committed render
  // (first render's at start): a dialog that opens in the same commit as a
  // new `onContainer` calls the previous one, harmless for state setters.
  const latestOnContainer = useRef(onContainer)
  useLayoutEffect(() => {
    latestOnContainer.current = onContainer
  })
  const attachContainer = useCallback((element: HTMLDivElement | null) => {
    container.current = element
    latestOnContainer.current(element)
  }, [])
  // The iframe comes without a title: screen readers get the dialog's
  useEffect(() => {
    const element = container.current
    if (!open || !element) return
    const name = (): void => {
      element.querySelector('iframe')?.setAttribute('title', title)
    }
    const observer = new MutationObserver(name)
    observer.observe(element, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
    }
  }, [open, title])

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!isClosedByService) onClose()
      }}
      // Not `medium` (544 px at most): the size is that of the service,
      // full screen on a phone
      size="full"
      maxWidth={false}
      // The focus goes into the iframe of Drive: the trap would take it back
      disableEnforceFocus
      slotProps={{
        paper: {
          // On the dialog itself, not its backdrop: the name screen readers
          // read (the id MUI labels it by names nothing here)
          'aria-label': title,
          // Twice the class: twake-mui sizes the paper with `&.full`
          sx: {
            '&&:not(.MuiDialog-paperFullScreen)': {
              m: 2,
              width: 'auto',
              maxWidth: 'calc(100% - 32px)',
              maxHeight: 'calc(100% - 32px)'
            }
          }
        }
      }}
      data-testid={`${name}-dialog`}
    >
      {error ? (
        <Alert severity="error" role="alert" sx={{ m: 2, mr: 7 }}>
          {error}
        </Alert>
      ) : null}
      <Box
        ref={attachContainer}
        data-testid={`${name}-picker`}
        aria-busy={placeholder ? true : undefined}
        // cozy-interapp writes the size the service asks for (`resize`) on
        // this box, over these sizes
        sx={{
          width,
          height,
          maxWidth: '100%',
          minHeight: 0,
          flexShrink: 1,
          '.MuiDialog-paperFullScreen > &': {
            width: 'auto',
            height: 'auto',
            flex: 1
          },
          '@media (prefers-reduced-motion: reduce)': {
            transition: 'none !important'
          },
          // Block: inline, the iframe sits on the text baseline, 4 px lower
          '& iframe': {
            display: 'block',
            width: '100%',
            height: '100%',
            border: 0
          }
        }}
      />
      {/* Siblings of the box: cozy-interapp owns what is inside it, and its
      iframe, 100% high, would be pushed down by anything above it */}
      {loadingLabel ? <Loading label={loadingLabel} /> : null}
      {placeholder ? (
        <Box sx={{ position: 'absolute', inset: 0 }}>{placeholder}</Box>
      ) : null}
      {closeButton?.isShown ? (
        <CloseButton name={name} onClose={onClose} {...closeButton} />
      ) : null}
    </Dialog>
  )
}

/** A progress bar, centred over the dialog, that takes no click. */
function Loading({ label }: { label: string }): ReactElement {
  return (
    <Box
      sx={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <CircularProgress aria-label={label} />
    </Box>
  )
}

/**
 * The close button of the dialog, over the service. Over a skeleton, it
 * covers its inert cross: the cross of CalendarEventSkeleton sits in a
 * header 58 px high, in a box of 34 × 34 centred in it, 32 px from the edge
 * (16 on a phone); the button is opaque so that one cross shows.
 */
function CloseButton({
  name,
  label,
  isOverSkeleton = false,
  onClose
}: NonNullable<IntentDialogProps['closeButton']> & {
  name: string
  onClose: () => void
}): ReactElement {
  const { isMobile } = useBreakpoints()
  return (
    <IconAction
      label={label}
      data-testid={`${name}-close`}
      onClick={onClose}
      sx={
        isOverSkeleton
          ? {
              position: 'absolute',
              top: 12,
              right: isMobile ? 16 : 32,
              zIndex: 1,
              width: 34,
              height: 34,
              bgcolor: 'background.paper'
            }
          : { position: 'absolute', top: 8, right: 8, zIndex: 1 }
      }
    >
      <Icon icon={Cross} />
    </IconAction>
  )
}
