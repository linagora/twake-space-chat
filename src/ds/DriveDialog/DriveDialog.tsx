// Local design system: the dialog that holds the picker of Twake Drive, an
// iframe another script puts in it (cozy-interapp, D36). Candidate for
// twake-ui.
import { useEffect, useRef, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Alert, Box, Dialog, DialogTitle } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export interface DriveDialogProps {
  open: boolean
  title: string
  closeLabel: string
  /** Shown over the picker when it cannot be opened or gives no file. */
  error: string | null
  onClose: () => void
  /** Where the picker goes, once the dialog is shown. */
  onContainer: (element: HTMLDivElement | null) => void
  /** Prefix of its ids: another intent (the scribe, D53) in the same dialog. */
  name?: string
}

export function DriveDialog({
  open,
  title,
  closeLabel,
  error,
  onClose,
  onContainer,
  name = 'drive'
}: DriveDialogProps): ReactElement {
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
      onClose={onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby={`${name}-title`}
      // The focus goes into the iframe of Drive: the trap would take it back
      disableEnforceFocus
      data-testid={`${name}-dialog`}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', pr: 1.5 }}>
        <DialogTitle id={`${name}-title`} sx={{ flex: 1 }}>
          {title}
        </DialogTitle>
        <IconAction
          label={closeLabel}
          data-testid={`${name}-close`}
          onClick={onClose}
        >
          <Icon icon={Cross} />
        </IconAction>
      </Box>
      {error ? (
        <Alert severity="error" role="alert" sx={{ mx: 3, mb: 2 }}>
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
