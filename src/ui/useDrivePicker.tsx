import { useEffect, useState, type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { type DriveLink } from '@/application/ports/DrivePicker'
import { STORAGE_KEYS } from '@/domain/extensions'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

// The room whose Drive picker opens again once back from the Twake SSO
const REOPEN_KEY = STORAGE_KEYS.driveReopen
// ponytail: the size Drive lets through; the homeserver's own limit
// (m.upload.size) if it is lower and users hit it
const MAX_FILE_SIZE = 50 * 1024 * 1024

/**
 * The « Drive » button of the composer (D36): the picker of Twake Drive in a
 * dialog; the files picked go to `onFiles`, as files dropped or attached,
 * or their public links to `onLinks`, as the user chooses in Drive (D200).
 * The first use of the page signs in to the Twake SSO, then comes back here.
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
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Drive draws its own close button once ready: one at a time
  const [isPickerReady, setIsPickerReady] = useState(false)
  const [isCloseAsked, setIsCloseAsked] = useState(false)

  // Back from the SSO, in the room it was asked for, once it is loaded
  useEffect(() => {
    if (!isReady || !picker?.isSignedIn()) return
    if (sessionStorage.getItem(REOPEN_KEY) !== roomId) return
    sessionStorage.removeItem(REOPEN_KEY)
    setIsOpen(true)
  }, [picker, roomId, isReady])

  useEffect(() => {
    if (!picker || !isOpen || !container) return
    let isCurrent = true
    setError(null)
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
        // To Sentry with its cause (#1073), even once the dialog is closed;
        // the screen only while it still shows this pick
        reportError(error)
        if (isCurrent) setError(t('drive.failed'))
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
          setIsOpen(true)
          return
        }
        sessionStorage.setItem(REOPEN_KEY, roomId)
        // Back from the SSO, the room reopens the picker; signed in by a
        // popup (inside Twake Space, D39), the page is still here
        picker
          .signIn()
          .then(() => {
            const isSignedIn = picker.isSignedIn()
            if (isSignedIn) {
              sessionStorage.removeItem(REOPEN_KEY)
              setIsOpen(true)
            }
            return isSignedIn
          })
          .catch(() => undefined)
      }
    },
    dialog: (
      <IntentDialog
        open={isOpen}
        title={t('drive.title')}
        error={error}
        onClose={() => {
          setIsOpen(false)
        }}
        onContainer={setContainer}
        closeButton={{
          label: t('common.close'),
          isShown: !isPickerReady || error !== null || isCloseAsked
        }}
      />
    )
  }
}
