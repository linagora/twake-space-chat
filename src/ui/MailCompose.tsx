import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import { Button } from '@linagora/twake-mui'

import { isEmbedded } from '@/app/embedSignIn'
import {
  type MailComposeOutcome,
  type MailComposer
} from '@/application/ports/MailComposer'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { useChatApp } from './chatAppContext'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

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

/**
 * The page of Twake Mail that opens a new message to `to`; without Twake
 * Mail, the mail app of the device
 */
function mailHref(mailUrl: string | null, to: string): string {
  const mailto = `mailto:${to}`
  return mailUrl
    ? `${mailUrl}/mailto/?uri=${encodeURIComponent(mailto)}`
    : mailto
}

/** A new message in Twake Mail, in a tab; without it, the mail app of the device */
function openMailInTab(mailUrl: string | null, to: string): void {
  window.open(mailHref(mailUrl, to), '_blank', 'noopener')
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
 * Shows the composer in `container` and tells what came of it, until the
 * returned stop: after it, nothing more is told (a composer replaced).
 */
function openComposer(
  composer: MailComposer,
  container: HTMLDivElement,
  to: string,
  on: {
    onHideCross: () => void
    onClosed: (outcome: MailComposeOutcome) => void
    onFailed: () => void
  }
): () => void {
  let isCurrent = true
  composer
    .compose(
      container,
      { to: [to] },
      {
        onHideCross: () => {
          if (isCurrent) on.onHideCross()
        }
      }
    )
    .then(result => {
      if (isCurrent) on.onClosed(result)
      return result
    })
    .catch(() => {
      if (isCurrent) on.onFailed()
    })
  return () => {
    isCurrent = false
    composer.stop()
  }
}

/** « E-mail sent » or « Draft saved », once the composer closed. */
function sayMailOutcome(t: Translate, outcome: MailComposeOutcome): void {
  if (outcome === 'cancelled') return
  showToast({
    message: t(OUTCOME_KEYS[outcome]),
    testId: 'mail-compose-outcome'
  })
}

/**
 * The composer could not show: a link the user follows (a tab opened
 * without their click would be blocked); a link, so it stays until closed.
 */
function offerMailLink(t: Translate, mailUrl: string | null, to: string): void {
  showToast({
    message: t('profile.mailUnavailable'),
    testId: 'mail-compose-fallback',
    action: close => (
      <Button
        component="a"
        href={mailHref(mailUrl, to)}
        target="_blank"
        rel="noopener"
        data-testid="mail-compose-open-mail"
        onClick={close}
      >
        {t('profile.openMail')}
      </Button>
    )
  })
}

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
  // Read by the Effect at the time the composer closes, not one of its
  // dependencies: a new language must not reopen the composer
  const sayOutcome = useEffectEvent((outcome: MailComposeOutcome) => {
    sayMailOutcome(t, outcome)
  })
  const offerLink = useEffectEvent((to: string) => {
    offerMailLink(t, twakeMailUrl, to)
  })

  useEffect(() => {
    if (!composer || to === null || !container) return
    setIsClosedByMail(false)
    return openComposer(composer, container, to, {
      onHideCross: () => {
        setIsClosedByMail(true)
      },
      onClosed: result => {
        setComposingTo(null)
        sayOutcome(result)
        app.tracking.trackUiAction({
          name: 'profile_email_closed',
          outcome: result
        })
      },
      onFailed: () => {
        setComposingTo(null)
        offerLink(to)
      }
    })
  }, [app, composer, to, container])

  if (twakeMailUrl === null || !composer) return null
  return (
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
  )
}
