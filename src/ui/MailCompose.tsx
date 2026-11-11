import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import { Button } from '@linagora/twake-mui'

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
 * Writes a new e-mail to `to` (D65), tracked as from a profile, on its own
 * and inside Twake Space alike: the composer of Twake Mail in a dialog of
 * Chat (on the overlay of Twake Space there, D111), signed in to the stack
 * of the workplace as Drive is; Twake Mail in a tab when the sign-in fails;
 * the mail app of the device without Twake Mail. The composer itself is
 * drawn by `MailComposeHost`, which this hook opens through `composingTo`.
 * Used by: PersonCard, ContactCard.
 */
export function useComposeMail(): (to: string) => void {
  const { app, twakeMailUrl = null } = useChatApp()
  const composer = app.mailComposer
  const opened = (to: string, isInWindow: boolean): void => {
    if (isInWindow) setComposingTo(to)
    // ponytail: after a refused sign-in this tab opens out of the click and
    // the browser blocks it; Chat cannot tell, as window.open with
    // « noopener » returns null even when it opened (HTML, window open steps:
    // https://html.spec.whatwg.org/multipage/nav-history-apis.html#window-open-steps).
    // A link toast (offerMailLink) would fix it, once a spec asks for it.
    else openMailInTab(twakeMailUrl, to)
    app.tracking.trackUiAction({
      name: 'profile_email_opened',
      hasTwakeMail: twakeMailUrl !== null,
      isInWindow,
      input: 'pointer'
    })
  }
  return to => {
    if (twakeMailUrl === null || !composer) {
      opened(to, false)
      return
    }
    // Signed in already (Drive or the Scribe did it): the dialog at once
    if (composer.isSignedIn()) {
      opened(to, true)
      return
    }
    void signIn(composer).then(isSignedIn => {
      opened(to, isSignedIn)
      return isSignedIn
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
