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

// The room whose Drive picker opens again once back from the Twake SSO
const REOPEN_KEY = STORAGE_KEYS.driveReopen
// ponytail: the size Drive lets through; the homeserver's own limit
// (m.upload.size) if it is lower and users hit it
const MAX_FILE_SIZE = 50 * 1024 * 1024

/**
 * Tells the diagnostics where the picker failed (#1257): `sdk`, `token`,
 * `intent-create` or `intent-timeout`, read on the `stage` of the error
 * (`DrivePickError`), or `render` for the dialog itself. Sentry gets the
 * stage as the operation of the area `drive`, with the message scrubbed of
 * ids and tokens (`reportDiagnostic`). Any other `stage` an error happens to
 * carry is no name of an operation: that failure is one without stage, told
 * by the global report alone.
 * Used by: `useDrivePicker`.
 */
function reportStage(error: unknown, stage: unknown): void {
  // `render` is the stage of the UI itself, not one of the port
  if (stage !== 'render' && !isDrivePickStage(stage)) return
  reportDiagnostic(error, { area: 'drive', operation: stage })
}

/**
 * Catches an error thrown while the dialog of Drive is drawn, so that it
 * never reaches the conversation around it nor the crash screen of the page
 * (`RootErrorBoundary`, D728).
 *
 * How it works: an error boundary must be a class, since only a class has
 * `getDerivedStateFromError`. Once it caught an error it draws nothing and
 * tells `onError`; it starts again when its owner gives it a new `key`.
 *
 * Used by: `useDrivePicker`, around `IntentDialog`.
 */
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

/**
 * The « Drive » button of the composer (D36): the picker of Twake Drive in a
 * dialog; the files picked go to `onFiles`, as files dropped or attached,
 * or their public links to `onLinks`, as the user chooses in Drive (D200).
 * The first use of the page signs in to the Twake SSO, then comes back here.
 *
 * Whatever fails (a rejection of the picker, the dialog breaking as it is
 * drawn), the dialog closes, the conversation stays and a toast says to try
 * again (#1257); Sentry is told the stage.
 *
 * Used by: `useConversationUploads`.
 */
export function useDrivePicker(
  roomId: string,
  /** The files picked, and how many shortcuts were left out (#245). */
  onFiles: (files: readonly File[], shortcuts: number) => void,
  onLinks: (links: readonly DriveLink[]) => void,
  /** The conversation is loaded: back from the SSO, it can take files. */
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
  // How many times the dialog was opened: the `key` of its boundary, so that
  // a dialog that broke is drawn anew at the next try, never before
  const [opens, setOpens] = useState(0)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  // Drive draws its own close button once ready: one at a time
  const [isPickerReady, setIsPickerReady] = useState(false)
  const [isCloseAsked, setIsCloseAsked] = useState(false)
  const open = (): void => {
    // The skeleton from the first frame of a dialog opened again
    setIsPickerReady(false)
    setOpens(count => count + 1)
    setIsOpen(true)
  }
  // The error of an action is a toast, never an alert in a dialog left open
  const closeOnFailure = (): void => {
    setIsOpen(false)
    showToast({ message: t('drive.failed'), isError: true })
  }

  // Back from the SSO, in the room it was asked for, once it is loaded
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
        // Shortcuts alone (#245): no file, but the user hears why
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
        // To Sentry with its cause (#1073) and, apart, with the stage that
        // failed (#1257), even once the dialog is closed; the screen only
        // while it still shows this pick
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
        // Back from the SSO, the room reopens the picker; signed in silently
        // in a hidden frame (no popup), the page is still here. Without an
        // SSO session the sign-in rejects: a toast, nothing to reopen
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
