// Local design system: the dialog that holds the picker of Twake Drive, an
// iframe another script puts in it (cozy-interapp, D36), or another intent
// (the composer of Twake Mail, D65), or one Chat renders itself (the form of
// Twake Calendar, Dxxx). The service draws its own title, and its close
// button once ready. Candidate for twake-ui.
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Alert,
  Box,
  CircularProgress,
  Dialog,
  type DialogProps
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
  onContainer?: (element: HTMLDivElement | null) => void
  /** What Chat renders in the box itself, in place of another script. */
  children?: ReactNode
  /** A progress bar of that name, centred, in place of the children. */
  loadingLabel?: string
  /**
   * Where the dialog is drawn; absent: the theme's (the overlay of Twake
   * Space there, D111).
   */
  container?: DialogProps['container']
  /**
   * Prefix of its test ids: another intent in the same dialog. A closed
   * set, so that no caller names it after a service, a file or a person.
   */
  name?: 'drive' | 'mail-compose' | 'meeting'
  /**
   * Only the service closes it (« Save & close » of Twake Mail): a click
   * beside it or Escape would drop what is being written.
   */
  isClosedByService?: boolean
  /**
   * The close button of the dialog, over the service: while it loads, on an
   * error, or when it asks for it. Absent: the service has the only one.
   */
  closeButton?: { label: string; isShown: boolean }
}

export function IntentDialog({
  open,
  title,
  error,
  onClose,
  onContainer,
  name = 'drive',
  isClosedByService = false,
  closeButton,
  children,
  loadingLabel,
  container
}: IntentDialogProps): ReactElement {
  const box = useRef<HTMLDivElement | null>(null)
  // The iframe comes without a title: screen readers get the dialog's
  useEffect(() => {
    const element = box.current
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
      container={container}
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
        ref={(element: HTMLDivElement | null) => {
          box.current = element
          onContainer?.(element)
        }}
        data-testid={`${name}-picker`}
        // cozy-interapp writes the size the service asks for (`resize`) on
        // this box, over these: 900 × 800 as Twake Calendar and the dialog
        // of Drive
        sx={{
          width: 900,
          height: 800,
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
      >
        <BoxContent loadingLabel={loadingLabel}>{children}</BoxContent>
      </Box>
      {closeButton?.isShown ? (
        <IconAction
          label={closeButton.label}
          data-testid={`${name}-close`}
          onClick={onClose}
          sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}
        >
          <Icon icon={Cross} />
        </IconAction>
      ) : null}
    </Dialog>
  )
}

/** What Chat renders in the box, or a progress bar while it loads. */
function BoxContent({
  loadingLabel,
  children
}: {
  loadingLabel: string | undefined
  children: ReactNode
}): ReactNode {
  if (!loadingLabel) return children
  return (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <CircularProgress aria-label={loadingLabel} />
    </Box>
  )
}
