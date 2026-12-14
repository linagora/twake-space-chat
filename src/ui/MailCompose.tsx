import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import { MailComposerSkeleton } from '@linagora/twake-app-skeleton/mail'
import { Button, useBreakpoints } from '@linagora/twake-mui'

import {
  type MailComposeOutcome,
  type MailComposer
} from '@/application/ports/MailComposer'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'
import { type EmailLinks } from '@/ds/RichText/EmailLinks'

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
 * Mail, the mail app of the device.
 * Used by: the fallbacks of useComposeMail, « Open in Mail » of an e-mail
 * address in a message (MessageItem).
 */
export function mailHref(mailUrl: string | null, to: string): string {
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
 * Signs in to the Twake SSO as for the picker of Drive (a hidden frame, then
 * a popup); whether the composer can show after it: refused, or still
 * signed out, it cannot.
 */
async function signIn(composer: MailComposer): Promise<boolean> {
  // Refused (popup closed or blocked): told by the state read below
  await composer.signIn().catch(() => undefined)
  return composer.isSignedIn()
}

/**
 * Writes a new e-mail to `to` (D65), on its own and inside Twake Space
 * alike: the composer of Twake Mail in a dialog of Chat (on the overlay of
 * Twake Space there, D111), signed in to the stack of the workplace as Drive
 * is; a toast with the link to Twake Mail when the sign-in fails; Twake Mail
 * in a tab without a composer; the mail app of the device without Twake
 * Mail. The composer itself is drawn by `MailComposeHost`, which this hook
 * opens through `composingTo`.
 * Used by: PersonCard, ContactCard, MessageItem (through useMessageEmails).
 * @param isFromProfile - tracked as `profile_email_opened`, as a profile
 *   writes (the default); false: the caller tracks it its own way
 */
export function useComposeMail(isFromProfile = true): (to: string) => void {
  const { t } = useI18n()
  const { app, twakeMailUrl = null } = useChatApp()
  const composer = app.mailComposer
  const tracked = (isInWindow: boolean): void => {
    if (!isFromProfile) return
    app.tracking.trackUiAction({
      name: 'profile_email_opened',
      hasTwakeMail: twakeMailUrl !== null,
      isInWindow,
      input: 'pointer'
    })
  }
  return to => {
    if (twakeMailUrl === null || !composer) {
      openMailInTab(twakeMailUrl, to)
      tracked(false)
      return
    }
    // Signed in already (Drive or the Scribe did it): the dialog at once
    if (composer.isSignedIn()) {
      setComposingTo(to)
      tracked(true)
      return
    }
    void signIn(composer).then(isSignedIn => {
      // Not a tab: opened after the await it is out of the click, the
      // browser blocks it, and window.open with « noopener » returns null
      // either way, so Chat could not tell. A link is one click away.
      if (isSignedIn) setComposingTo(to)
      else offerMailLink(t, twakeMailUrl, to)
      tracked(isSignedIn)
      return isSignedIn
    })
  }
}

/**
 * The e-mail addresses of a message (D795): a click writes to the address
 * as a profile does (`useComposeMail`, with its fallbacks), « Open in Mail »
 * of their menu opens a new message in Twake Mail, or the mail app of the
 * device without it; both tracked as `email_address_used` alone, never as
 * an e-mail of a profile.
 * Used by: MessageItem, for the `email` of its RichText.
 */
export function useMessageEmails(roomId: string): EmailLinks {
  const { t } = useI18n()
  const { app, twakeMailUrl = null } = useChatApp()
  const composeMail = useComposeMail(false)
  const tracked = (action: 'compose' | 'open_in_mail'): void => {
    app.tracking.trackUiAction({
      name: 'email_address_used',
      roomId,
      action,
      input: 'pointer'
    })
  }
  return {
    composeLabel: t('chat.emailCompose'),
    openInMailLabel: t('chat.emailOpenInMail'),
    mailHref: address => mailHref(twakeMailUrl, address),
    onCompose: address => {
      composeMail(address)
      tracked('compose')
    },
    onOpenInMail: () => {
      tracked('open_in_mail')
    }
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
    onReady: () => void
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
        onReady: () => {
          if (isCurrent) on.onReady()
        },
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
  const [isReady, setIsReady] = useState(false)
  const { isMobile } = useBreakpoints()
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
    const stop = openComposer(composer, container, to, {
      onReady: () => {
        setIsReady(true)
      },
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
    // The host stays mounted: back to « loading » for the next opening
    // before its first frame, not when it starts
    return () => {
      stop()
      setIsReady(false)
    }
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
      // Not during the fade-out, once `to` is null
      loadingLabel={to !== null && !isReady ? t('common.loading') : undefined}
      placeholder={
        to !== null && !isReady ? (
          <MailComposerSkeleton
            data-testid="mail-compose-skeleton"
            to={to}
            isMobile={isMobile}
            labels={{
              title: t('profile.mailNewMessage'),
              subject: t('profile.mailSubject'),
              send: t('common.send'),
              loading: t('common.loading'),
              close: t('common.close')
            }}
            onClose={() => {
              setComposingTo(null)
            }}
          />
        ) : null
      }
    />
  )
}
