import {
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useState
} from 'react'

import { Email, Icon, Openwith } from '@linagora/twake-icons'
import { ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { modifiedClick } from './modifiedClick'

export interface EmailLinks {
  composeLabel: string
  openInMailLabel: string
  mailHref: (address: string) => string
  onCompose: (address: string) => void
  onOpenInMail?: (address: string) => void
}

interface EmailTarget {
  link: HTMLAnchorElement
  address: string
}

function addressOf(href: string): string | null {
  try {
    return (
      decodeURIComponent(href.slice('mailto:'.length).replace(/\?.*/s, '')) ||
      null
    )
  } catch {
    return null
  }
}

function emailTargetOf(target: EventTarget): EmailTarget | null {
  const link = (target as Element).closest<HTMLAnchorElement>(
    'a[href^="mailto:" i]'
  )
  if (!link) return null
  const address = addressOf(link.href)
  return address ? { link, address } : null
}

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
