// Local design system: the dialog that holds the picker of Twake Drive, an
// iframe another script puts in it (cozy-interapp, D36), or another intent
// (the composer of Twake Mail, D65). The service draws its own title and
// close button: the dialog adds none. Candidate for twake-ui.
import { useEffect, useRef, type ReactElement } from 'react'

import { Alert, Box, Dialog } from '@linagora/twake-mui'

export interface IntentDialogProps {
  open: boolean
  /** Names the dialog and its iframe for screen readers. */
  title: string
  /** Shown over the picker when it cannot be opened or gives no file. */
  error: string | null
  onClose: () => void
  /** Where the picker goes, once the dialog is shown. */
  onContainer: (element: HTMLDivElement | null) => void
  /** Prefix of its test ids: another intent in the same dialog. */
  name?: string
  /**
   * Only the service closes it (« Save & close » of Twake Mail): a click
   * beside it or Escape would drop what is being written.
   */
  isClosedByService?: boolean
}

export function IntentDialog({
  open,
  title,
  error,
  onClose,
  onContainer,
  name = 'drive',
  isClosedByService = false
}: IntentDialogProps): ReactElement {
  const container = useRef<HTMLDivElement | null>(null)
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
      fullWidth
      maxWidth="md"
      aria-label={title}
      // The focus goes into the iframe of Drive: the trap would take it back
      disableEnforceFocus
      // Never on the overlay of Twake Space (D110): the iframe of the
      // service talks to the window of its parent, and cozy-interapp listens
      // on the window of the app
      container={() => document.body}
      data-testid={`${name}-dialog`}
    >
      {error ? (
        <Alert severity="error" role="alert" sx={{ m: 2 }}>
          {error}
        </Alert>
      ) : null}
      <Box
        ref={(element: HTMLDivElement | null) => {
          container.current = element
          onContainer(element)
        }}
        data-testid={`${name}-picker`}
        sx={{
          height: '70vh',
          '& iframe': { width: '100%', height: '100%', border: 0 }
        }}
      />
    </Dialog>
  )
}
