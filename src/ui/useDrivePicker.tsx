import {
  Component,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { DrivePickerSkeleton } from '@linagora/twake-app-skeleton/drive'
import { useTheme } from '@linagora/twake-mui'

import { reportDiagnostic } from '@/app/errorReporting'
import {
  isDrivePickStage,
  type DriveLink
} from '@/application/ports/DrivePicker'
import { STORAGE_KEYS } from '@/domain/extensions'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

const REOPEN_KEY = STORAGE_KEYS.driveReopen
const MAX_FILE_SIZE = 50 * 1024 * 1024

function reportStage(error: unknown, stage: unknown): void {
  if (stage !== 'render' && !isDrivePickStage(stage)) return
  reportDiagnostic(error, { area: 'drive', operation: stage })
}

class DialogBoundary extends Component<
  { children: ReactNode; onError: (error: unknown) => void },
  { hasFailed: boolean }
> {
  override state = { hasFailed: false }

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true }
  }

  override componentDidCatch(error: unknown): void {
    this.props.onError(error)
  }

  override render(): ReactNode {
    return this.state.hasFailed ? null : this.props.children
  }
}

export function useDrivePicker(
  roomId: string,
  onFiles: (files: readonly File[], shortcuts: number) => void,
  onLinks: (links: readonly DriveLink[]) => void,
  isReady: boolean
): {
  button: { label: string; onClick: () => void } | undefined
  dialog: ReactElement | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const picker = app.drivePicker
  const theme = useTheme()
  const [isOpen, setIsOpen] = useState(false)
  const [opens, setOpens] = useState(0)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [isPickerReady, setIsPickerReady] = useState(false)
  const [isCloseAsked, setIsCloseAsked] = useState(false)
  const open = (): void => {
    setIsPickerReady(false)
    setOpens(count => count + 1)
    setIsOpen(true)
  }
  const closeOnFailure = (): void => {
    setIsOpen(false)
    showToast({ message: t('drive.failed'), isError: true })
  }

  useEffect(() => {
    if (!isReady || !picker?.isSignedIn()) return
    if (sessionStorage.getItem(REOPEN_KEY) !== roomId) return
    sessionStorage.removeItem(REOPEN_KEY)
    open()
  }, [picker, roomId, isReady])

  useEffect(() => {
    if (!picker || !isOpen || !container) return
    let isCurrent = true
    setIsPickerReady(false)
    setIsCloseAsked(false)
    picker
      .pick(container, {
        attachLabel: t('drive.attach'),
        linkLabel: t('drive.link'),
        theme: theme.palette.mode,
        maxFileSize: MAX_FILE_SIZE,
        onReady: () => {
          if (isCurrent) setIsPickerReady(true)
        },
        onCloseButton: isShown => {
          if (isCurrent) setIsCloseAsked(isShown)
        }
      })
      .then(picked => {
        if (!isCurrent) return picked
        setIsOpen(false)
        if (!picked) return picked
        const count =
          picked.kind === 'files' ? picked.files.length : picked.links.length
        if (picked.kind === 'files' && count === 0 && picked.shortcuts > 0) {
          onFiles([], picked.shortcuts)
          return picked
        }
        if (count === 0) return picked
        app.tracking.trackUiAction({
          name: 'drive_files_picked',
          roomId,
          count,
          as: picked.kind === 'files' ? 'attachment' : 'link',
          input: 'pointer'
        })
        if (picked.kind === 'files') onFiles(picked.files, picked.shortcuts)
        else onLinks(picked.links)
        return picked
      })
      .catch((error: unknown) => {
        reportError(error)
        reportStage(error, (error as { stage?: unknown } | null)?.stage)
        if (isCurrent) closeOnFailure()
      })
    return () => {
      isCurrent = false
      picker.stop()
    }
  }, [picker, isOpen, container])

  if (!picker) return { button: undefined, dialog: null }
  return {
    button: {
      label: t('drive.open'),
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'drive_picker_opened',
          roomId,
          input: 'pointer'
        })
        if (picker.isSignedIn()) {
          open()
          return
        }
        sessionStorage.setItem(REOPEN_KEY, roomId)
        picker
          .signIn()
          .then(() => {
            const isSignedIn = picker.isSignedIn()
            sessionStorage.removeItem(REOPEN_KEY)
            if (isSignedIn) open()
            else closeOnFailure()
            return isSignedIn
          })
          .catch(() => {
            sessionStorage.removeItem(REOPEN_KEY)
            closeOnFailure()
          })
      }
    },
    dialog: (
      <DialogBoundary
        key={opens}
        onError={error => {
          reportStage(error, 'render')
          closeOnFailure()
        }}
      >
        <IntentDialog
          open={isOpen}
          title={t('drive.title')}
          error={null}
          onClose={() => {
            setIsOpen(false)
          }}
          onContainer={setContainer}
          placeholder={
            isPickerReady ? null : (
              <DrivePickerSkeleton data-testid="drive-skeleton" />
            )
          }
          closeButton={{
            label: t('common.close'),
            isShown: !isPickerReady || isCloseAsked
          }}
        />
      </DialogBoundary>
    )
  }
}
