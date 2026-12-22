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
  title: string
  error: string | null
  onClose: () => void
  onContainer: (element: HTMLDivElement | null) => void
  loadingLabel?: string
  placeholder?: ReactNode
  name?: 'drive' | 'mail-compose' | 'meeting' | 'task' | 'docs'
  isClosedByService?: boolean
  closeButton?: { label: string; isShown: boolean; isOverSkeleton?: boolean }
}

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
  const latestOnContainer = useRef(onContainer)
  useLayoutEffect(() => {
    latestOnContainer.current = onContainer
  })
  const attachContainer = useCallback((element: HTMLDivElement | null) => {
    container.current = element
    latestOnContainer.current(element)
  }, [])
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
      size="full"
      maxWidth={false}
      disableEnforceFocus
      slotProps={{
        paper: {
          'aria-label': title,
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
          '& iframe': {
            display: 'block',
            width: '100%',
            height: '100%',
            border: 0
          }
        }}
      />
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
              height: 34
            }
          : { position: 'absolute', top: 8, right: 8, zIndex: 1 }
      }
    >
      <Icon icon={Cross} />
    </IconAction>
  )
}
