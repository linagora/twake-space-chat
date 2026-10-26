import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import { Button } from '@linagora/twake-mui'

import { isEmbedded } from '@/app/embedSignIn'
import { type MailComposeOutcome } from '@/application/ports/MailComposer'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'

import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/** Who the open composer writes to; null: none */
let composingTo: string | null = null
const listeners = new Set<() => void>()
const setComposingTo = (to: string | null): void => {
  composingTo = to
  listeners.forEach(listener => {
    listener()
  })
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The page of Twake Mail that opens a new message to `to` */
function mailtoUrlOf(mailUrl: string, to: string): string {
  return `${mailUrl}/mailto/?uri=${encodeURIComponent(`mailto:${to}`)}`
}

/** A new message in Twake Mail, in a tab; without it, the mail app of the device */
function openMailInTab(mailUrl: string | null, to: string): void {
  window.open(
    mailUrl ? mailtoUrlOf(mailUrl, to) : `mailto:${to}`,
    '_blank',
    'noopener'
  )
}

/**
 * A new message to `to` (D65): the composer of Twake Mail in a dialog of
 * Chat, a Cozy intent, when Chat is signed in to the Twake SSO on its own;
 * a tab inside Twake Space, without the stack of the workplace or without
 * Twake Mail. Returns whether it shows in Chat.
 */
export function composeMail(
  mailUrl: string | null,
  to: string,
  { canCompose, isEmbedded }: { canCompose: boolean; isEmbedded: boolean }
): boolean {
  if (mailUrl === null || isEmbedded || !canCompose) {
    openMailInTab(mailUrl, to)
    return false
  }
  setComposingTo(to)
  return true
}

/** Writes a new e-mail to `to` (D65), tracked as from a profile. */
export function useComposeMail(): (to: string) => void {
  const { app, twakeMailUrl } = useChatApp()
  return to => {
    const isInWindow = composeMail(twakeMailUrl ?? null, to, {
      canCompose: app.mailComposer?.isSignedIn() ?? false,
      isEmbedded: isEmbedded()
    })
    app.tracking.trackUiAction({
      name: 'profile_email_opened',
      hasTwakeMail: twakeMailUrl !== null && twakeMailUrl !== undefined,
      isInWindow,
      input: 'pointer'
    })
  }
}

const OUTCOME_KEYS = {
  sent: 'profile.mailSent',
  draft: 'profile.mailDraft'
} as const

/**
 * The composer of Twake Mail, kept over every screen of Chat while it is
 * open: closing the profile it came from does not close it.
 */
export function MailComposeHost(): ReactElement | null {
  const { t } = useI18n()
  const { app, twakeMailUrl = null } = useChatApp()
  const composer = app.mailComposer
  const to = useSyncExternalStore(subscribe, () => composingTo)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [isClosedByMail, setIsClosedByMail] = useState(false)
  const [outcome, setOutcome] = useState<MailComposeOutcome | null>(null)
  // The composer could not show: a link the user follows (a tab opened
  // without their click would be blocked)
  const [fallbackTo, setFallbackTo] = useState<string | null>(null)

  useEffect(() => {
    if (!composer || to === null || !container) return
    let isCurrent = true
    setIsClosedByMail(false)
    composer
      .compose(
        container,
        { to: [to] },
        {
          onHideCross: () => {
            if (isCurrent) setIsClosedByMail(true)
          }
        }
      )
      .then(result => {
        if (!isCurrent) return result
        setComposingTo(null)
        setOutcome(result === 'cancelled' ? null : result)
        app.tracking.trackUiAction({
          name: 'profile_email_closed',
          outcome: result
        })
        return result
      })
      .catch(() => {
        if (!isCurrent) return
        setComposingTo(null)
        setFallbackTo(to)
      })
    return () => {
      isCurrent = false
      composer.stop()
    }
  }, [app, composer, to, container])

  if (twakeMailUrl === null || !composer) return null
  const outcomeKey =
    outcome === null || outcome === 'cancelled' ? null : OUTCOME_KEYS[outcome]
  return (
    <>
      <IntentDialog
        open={to !== null}
        name="mail-compose"
        title={t('profile.mailWindow')}
        error={null}
        isClosedByService={isClosedByMail}
        onClose={() => {
          setComposingTo(null)
        }}
        onContainer={setContainer}
      />
      <PaneSnackbar
        open={outcomeKey !== null}
        message={outcomeKey === null ? '' : t(outcomeKey)}
        autoHideDuration={5000}
        data-testid="mail-compose-outcome"
        onClose={() => {
          setOutcome(null)
        }}
      />
      <PaneSnackbar
        open={fallbackTo !== null}
        message={t('profile.mailUnavailable')}
        data-testid="mail-compose-fallback"
        onClose={() => {
          setFallbackTo(null)
        }}
        action={
          <Button
            component="a"
            href={mailtoUrlOf(twakeMailUrl, fallbackTo ?? '')}
            target="_blank"
            rel="noopener"
            onClick={() => {
              setFallbackTo(null)
            }}
          >
            {t('profile.openMail')}
          </Button>
        }
      />
    </>
  )
}
