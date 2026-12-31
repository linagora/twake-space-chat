import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactElement
} from 'react'

import { MailComposerSkeleton } from '@linagora/twake-app-skeleton/mail'
import { Button, useBreakpoints } from '@linagora/twake-mui'

import { isTeamsTab } from '@/app/teamsTab'
import {
  type MailComposeOutcome,
  type MailComposer
} from '@/application/ports/MailComposer'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'
import { type EmailLinks } from '@/ds/RichText/EmailLinks'

import { useChatApp } from './chatAppContext'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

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

export function mailHref(mailUrl: string | null, to: string): string {
  const mailto = `mailto:${to}`
  return mailUrl
    ? `${mailUrl}/mailto/?uri=${encodeURIComponent(mailto)}`
    : mailto
}

function openMailInTab(mailUrl: string | null, to: string): void {
  window.open(mailHref(mailUrl, to), '_blank', 'noopener')
}

async function signIn(composer: MailComposer): Promise<boolean> {
  await composer.signIn().catch(() => undefined)
  return composer.isSignedIn()
}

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
      if (twakeMailUrl !== null && isTeamsTab()) {
        offerMailLink(t, twakeMailUrl, to)
      } else openMailInTab(twakeMailUrl, to)
      tracked(false)
      return
    }
    if (composer.isSignedIn()) {
      setComposingTo(to)
      tracked(true)
      return
    }
    void signIn(composer).then(isSignedIn => {
      if (isSignedIn) setComposingTo(to)
      else offerMailLink(t, twakeMailUrl, to)
      tracked(isSignedIn)
      return isSignedIn
    })
  }
}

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

function sayMailOutcome(t: Translate, outcome: MailComposeOutcome): void {
  if (outcome === 'cancelled') return
  showToast({
    message: t(OUTCOME_KEYS[outcome]),
    testId: 'mail-compose-outcome'
  })
}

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

export function MailComposeHost(): ReactElement | null {
  const { t } = useI18n()
  const { app, twakeMailUrl = null } = useChatApp()
  const composer = app.mailComposer
  const to = useSyncExternalStore(subscribe, () => composingTo)
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const [isClosedByMail, setIsClosedByMail] = useState(false)
  const [isReady, setIsReady] = useState(false)
  const { isMobile } = useBreakpoints()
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
