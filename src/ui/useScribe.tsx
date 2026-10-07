import { useEffect, useState, type ReactElement } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { type ScribePrompt } from '@/domain/scribe'
import { type ComposerProps } from '@/ds/Composer/Composer'
import { DriveDialog } from '@/ds/DriveDialog/DriveDialog'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

interface Request {
  prompt: ScribePrompt
  text: string
  replace: (text: string) => void
}

/**
 * The Scribe of the composer (D53): the scribe of Twake Assistant in a
 * dialog, on the text being written; the answer the user picks replaces it.
 * The first use of the page signs in to the Twake SSO.
 *
 * ponytail: back from a sign-in by redirection the scribe does not open
 * again; the user clicks once more (Drive reopens, D36)
 */
export function useScribe(roomId: string): {
  composer: ComposerProps['scribe']
  dialog: ReactElement | null
} {
  const { t } = useI18n()
  const { app } = useChatApp()
  const scribe = app.scribe
  const theme = useTheme()
  const [request, setRequest] = useState<Request | null>(null)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!scribe || !request || !container) return
    let isCurrent = true
    setError(null)
    scribe
      .open(
        container,
        {
          text: request.text,
          prompt: request.prompt,
          replaceLabel: t('scribe.replace'),
          theme: theme.palette.mode
        },
        answer => {
          if (!isCurrent) return
          request.replace(answer)
          setRequest(null)
          app.trackUiAction({
            name: 'scribe_answer_used',
            roomId,
            input: 'pointer'
          })
        }
      )
      .catch(() => {
        if (isCurrent) setError(t('scribe.failed'))
      })
    return () => {
      isCurrent = false
      scribe.stop()
    }
  }, [scribe, request, container])

  if (!scribe) return { composer: undefined, dialog: null }
  return {
    composer: {
      label: t('scribe.label'),
      optionsLabel: t('scribe.options'),
      labelFor: name => t(`scribe.option.${name}`),
      onPick: (prompt, text, replace) => {
        app.trackUiAction({
          name: 'scribe_opened',
          roomId,
          prompt,
          input: 'pointer'
        })
        if (scribe.isSignedIn()) {
          setRequest({ prompt, text, replace })
          return
        }
        // Signed in by a popup (inside Twake Space, D39), the page is still here
        scribe
          .signIn()
          .then(() => {
            if (scribe.isSignedIn()) setRequest({ prompt, text, replace })
            return undefined
          })
          .catch(() => undefined)
      }
    },
    dialog: (
      <DriveDialog
        name="scribe"
        open={request !== null}
        title={t('scribe.title')}
        closeLabel={t('common.close')}
        error={error}
        onClose={() => {
          setRequest(null)
        }}
        onContainer={setContainer}
      />
    )
  }
}
