// Local design system: the e-mail addresses of a message (D795). Plain and
// formatted text both draw an address as a mailto: link; the root of
// RichText hands every click and right click on one to this single place,
// so that a mailto: link the sender wrote behaves as a bare address.
import {
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useState
} from 'react'

import { Email, Icon, Openwith } from '@linagora/twake-icons'
import { ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { modifiedClick } from './modifiedClick'

/** What the reader can do with an address: write to it, or open Mail. */
export interface EmailLinks {
  composeLabel: string
  openInMailLabel: string
  /** The page that opens a new message to the address (Twake Mail, mailto:). */
  mailHref: (address: string) => string
  /** A click, or « Compose an e-mail » of the menu. */
  onCompose: (address: string) => void
  /** « Open in Mail » was followed (for the analytics). */
  onOpenInMail?: (address: string) => void
}

interface EmailTarget {
  link: HTMLAnchorElement
  address: string
}

/**
 * The address a mailto: href writes to, without its query (`?subject=` of
 * the sender); null when it names none.
 */
function addressOf(href: string): string | null {
  try {
    return (
      decodeURIComponent(href.slice('mailto:'.length).replace(/\?.*/s, '')) ||
      null
    )
  } catch {
    // A broken escape (%E0) the sender wrote: left to the browser
    return null
  }
}

/** The mailto: link under the pointer and its address; null for any other. */
function emailTargetOf(target: EventTarget): EmailTarget | null {
  const link = (target as Element).closest<HTMLAnchorElement>(
    'a[href^="mailto:" i]'
  )
  if (!link) return null
  // The href as the page reads it: its scheme in lower case
  const address = addressOf(link.href)
  return address ? { link, address } : null
}

/** « Compose an e-mail » and « Open in Mail », on the link right-clicked. */
function EmailMenu({
  email,
  target,
  onClose
}: {
  email: EmailLinks
  target: EmailTarget | null
  onClose: () => void
}): ReactElement {
  return (
    <Menu
      open={target !== null}
      anchorEl={target?.link}
      onClose={onClose}
      // A right click: the menu is just there (D633)
      transitionDuration={0}
    >
      <MenuItem
        data-testid="message-email-compose"
        onClick={() => {
          onClose()
          if (target) email.onCompose(target.address)
        }}
      >
        <ListItemIcon>
          <Icon icon={Email} />
        </ListItemIcon>
        {email.composeLabel}
      </MenuItem>
      <MenuItem
        component="a"
        href={target ? email.mailHref(target.address) : undefined}
        target="_blank"
        rel="noopener"
        data-testid="message-email-open-mail"
        onClick={() => {
          onClose()
          if (target) email.onOpenInMail?.(target.address)
        }}
      >
        <ListItemIcon>
          <Icon icon={Openwith} />
        </ListItemIcon>
        {email.openInMailLabel}
      </MenuItem>
    </Menu>
  )
}

/**
 * The address of a plain text: a mailto: link, so that a click asking for a
 * new tab is the browser's; plain text when the caller offers nothing.
 *
 * Used by: RichText.
 */
export function EmailAddress({
  address,
  email
}: {
  address: string
  email: EmailLinks | undefined
}): ReactNode {
  return email ? (
    <a href={`mailto:${address}`} data-testid="message-email">
      {address}
    </a>
  ) : (
    address
  )
}

const NO_EMAIL_LINKS = {
  onClick: () => undefined,
  onContextMenu: () => undefined,
  menu: null
}

/**
 * The click and right-click handlers of the e-mail links of a text, and the
 * menu the right click (or Shift+F10, which fires the same event) opens.
 * The handlers do nothing on any other link, and everything is off when
 * `email` is absent: a mailto: link is then an ordinary link.
 *
 * Used by: RichText, on its root (delegation: the links of a formatted
 * message are HTML, not React elements).
 */
export function useEmailLinks(email: EmailLinks | undefined): {
  onClick: (event: MouseEvent) => void
  onContextMenu: (event: MouseEvent) => void
  menu: ReactElement | null
} {
  const [menuOf, setMenuOf] = useState<EmailTarget | null>(null)
  if (!email) return NO_EMAIL_LINKS
  const close = (): void => {
    setMenuOf(null)
  }
  return {
    onClick: event => {
      const target = emailTargetOf(event.target)
      if (!target || modifiedClick(event)) return
      event.preventDefault()
      email.onCompose(target.address)
    },
    onContextMenu: event => {
      const target = emailTargetOf(event.target)
      if (!target) return
      event.preventDefault()
      setMenuOf(target)
    },
    menu: <EmailMenu email={email} target={menuOf} onClose={close} />
  }
}
