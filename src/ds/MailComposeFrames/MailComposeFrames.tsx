// Local design system: the composer of Twake Mail over the page (D65), as
// TwakeSpace shows the composer of a team mailbox: the facade of Mail in a
// hidden frame of the size of the page, and the overlay it draws on, over
// the page, cut to the region Mail says it draws in, so that the rest of the
// page keeps its clicks.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import { Box } from '@linagora/twake-mui'

const OVERLAY_REGION = 'twake-embed:overlay-region'
const LOGIN_REQUIRED = 'twake-embed:login-required'
/** The name of the facade; the overlay is found by it (`<name>:overlay`) */
const NAME = 'twake-mail-compose'
/** A composer that never shows (Mail unreachable, an old Mail) gives way */
const SHOW_TIMEOUT_MS = 20_000

interface OverlayBox {
  x: number
  y: number
  width: number
  height: number
}
type Region = 'full' | readonly OverlayBox[]

function isBox(value: unknown): value is OverlayBox {
  if (typeof value !== 'object' || value === null) return false
  const { x, y, width, height } = value as Record<string, unknown>
  return [x, y, width, height].every(
    side => typeof side === 'number' && Number.isFinite(side)
  )
}

function readRegion(value: unknown): Region | null {
  if (value === 'full') return 'full'
  return Array.isArray(value) && value.length <= 32 && value.every(isBox)
    ? value
    : null
}

/** Nothing until Mail says what it draws */
export function clipPathOf(region: Region | null): string {
  if (region === 'full') return 'none'
  if (region === null || region.length === 0) return 'inset(0 0 100% 0)'
  return `path('${region
    .map(({ x, y, width, height }) =>
      ['M', x, ' ', y, 'h', width, 'v', height, 'h', -width, 'Z'].join('')
    )
    .join(' ')}')`
}

export interface MailComposeFramesProps {
  /** Twake Mail (`TWAKE_MAIL_URL`) */
  mailUrl: string
  /** The address of the new message */
  to: string
  /** Names the frame of the composer for screen readers */
  title: string
  /** The last composer closed: the frames may go */
  onClosed: () => void
  /** Mail needs the user at its SSO, or never showed: the caller opens a tab */
  onUnavailable: () => void
}

export function MailComposeFrames({
  mailUrl,
  to,
  title,
  onClosed,
  onUnavailable
}: MailComposeFramesProps): ReactElement {
  const [region, setRegion] = useState<Region | null>(null)
  const hasShown = useRef(false)
  const origin = new URL(mailUrl).origin
  const callbacks = useRef({ onClosed, onUnavailable })
  callbacks.current = { onClosed, onUnavailable }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!hasShown.current) callbacks.current.onUnavailable()
    }, SHOW_TIMEOUT_MS)
    const listen = (event: MessageEvent): void => {
      // Both frames of Mail, and nothing else
      if (event.origin !== origin) return
      const data: unknown = event.data
      if (typeof data !== 'object' || data === null) return
      const { type, region: value } = data as Record<string, unknown>
      if (type === LOGIN_REQUIRED) {
        callbacks.current.onUnavailable()
        return
      }
      if (type !== OVERLAY_REGION) return
      const next = readRegion(value)
      if (next === null) return
      const isEmpty = next !== 'full' && next.length === 0
      if (!isEmpty) hasShown.current = true
      else if (hasShown.current) callbacks.current.onClosed()
      setRegion(next)
    }
    window.addEventListener('message', listen)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('message', listen)
    }
  }, [origin])

  const link = `${mailUrl}/embed/compose?uri=${encodeURIComponent(`mailto:${to}`)}`
  const clipPath = clipPathOf(region)
  const isEmpty = clipPath.startsWith('inset(')
  const frame = {
    position: 'fixed',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 0,
    background: 'transparent',
    // A frame whose colour scheme differs from the page is painted opaque
    colorScheme: 'normal'
  } as const

  return createPortal(
    <>
      {/* The facade: laid out on the size of the page, never seen */}
      <Box
        component="iframe"
        name={NAME}
        src={link}
        title={title}
        aria-hidden
        tabIndex={-1}
        data-testid="mail-compose-facade"
        sx={{ ...frame, visibility: 'hidden', pointerEvents: 'none' }}
      />
      <Box
        component="iframe"
        name={`${NAME}:overlay`}
        src={`${mailUrl}/embed/overlay.html`}
        title={title}
        aria-hidden={isEmpty || undefined}
        tabIndex={isEmpty ? -1 : undefined}
        data-testid="mail-compose-overlay"
        sx={{
          ...frame,
          clipPath,
          zIndex: theme => theme.zIndex.modal - 1
        }}
      />
    </>,
    document.body
  )
}
