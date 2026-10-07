import { useState, useSyncExternalStore, type ReactElement } from 'react'

import { Button, Snackbar } from '@linagora/twake-mui'

import { MailComposeFrames } from '@/ds/MailComposeFrames/MailComposeFrames'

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

/** A new message in Twake Mail, in a tab; without it, the mail app of the device */
export function openMailInTab(mailUrl: string | null, to: string): void {
  const mailto = `mailto:${to}`
  window.open(
    mailUrl ? `${mailUrl}/mailto/?uri=${encodeURIComponent(mailto)}` : mailto,
    '_blank',
    'noopener'
  )
}

/**
 * A new message to `to` (D65): in the composer of Twake Mail over the page
 * of Chat on its own; in a tab inside Twake Space, or without Twake Mail.
 * Returns whether it shows in Chat.
 */
export function composeMail(
  mailUrl: string | null,
  to: string,
  isEmbedded: boolean
): boolean {
  if (mailUrl === null || isEmbedded) {
    openMailInTab(mailUrl, to)
    return false
  }
  setComposingTo(to)
  return true
}

/**
 * The composer of Twake Mail, kept over every screen of Chat while it is
 * open: closing the profile it came from does not close it.
 */
export function MailComposeHost(): ReactElement | null {
  const { t } = useI18n()
  const { twakeMailUrl = null } = useChatApp()
  const to = useSyncExternalStore(subscribe, () => composingTo)
  // The composer could not show: a link the user follows (a tab opened
  // without their click would be blocked)
  const [fallbackTo, setFallbackTo] = useState<string | null>(null)
  if (twakeMailUrl === null) return null
  return (
    <>
      {to === null ? null : (
        <MailComposeFrames
          // A new address, a new composer
          key={to}
          mailUrl={twakeMailUrl}
          to={to}
          title={t('profile.mailWindow')}
          onClosed={() => {
            setComposingTo(null)
          }}
          onUnavailable={() => {
            setComposingTo(null)
            setFallbackTo(to)
          }}
        />
      )}
      <Snackbar
        open={fallbackTo !== null}
        message={t('profile.mailUnavailable')}
        data-testid="mail-compose-fallback"
        onClose={() => {
          setFallbackTo(null)
        }}
        action={
          <Button
            component="a"
            href={`${twakeMailUrl}/mailto/?uri=${encodeURIComponent(`mailto:${fallbackTo ?? ''}`)}`}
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
