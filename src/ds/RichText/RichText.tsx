import { type MouseEvent, type ReactElement, useEffect, useState } from 'react'

import { Copy, Icon, Telephone } from '@linagora/twake-icons'
import { Box, ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { Highlight } from '../Highlight/Highlight'
import { findMatches } from '../Highlight/findMatches'
import { useCodeExpandPre } from './CodeExpand'
import { EmailAddress, type EmailLinks, useEmailLinks } from './EmailLinks'
import { Expansions } from './Expansions'
import { PacmanText } from './PacmanText'
import { type TableExpandLabels } from './TableExpand'
import { formattedStyles } from './formattedStyles'
import { bareLink, linkPills } from './linkPill'
import { splitLinks } from './linkify'
import { modifiedClick } from './modifiedClick'
import { pacmanHtml } from './pacmanHtml'
import {
  EVERYONE,
  RoomPill,
  pillEveryone,
  roomMentionStyles
} from './roomMention'
import { sanitizeMessageHtml } from './sanitizeMessageHtml'

export interface RichTextProps {
  html: string | null
  text: string
  highlight?: string
  onUserLinkClick?: (userId: string) => void
  personName?: (userId: string) => string | undefined
  ownUserId?: string
  everyone?: boolean
  onEveryoneClick?: () => void
  onRoomLinkClick?: (
    roomId: string,
    eventId: string | null,
    via: readonly string[]
  ) => void
  parseLink?: (href: string) =>
    | { kind: 'user'; userId: string }
    | {
        kind: 'room'
        roomId: string
        eventId: string | null
        via: readonly string[]
      }
    | null
  onWebLinkClick?: (href: string) => boolean
  phone?: {
    callLabel: (number: string) => string
    copyLabel: string
    target?: '_blank' | undefined
    onAction?: (action: 'call' | 'copy') => void
  }
  email?: EmailLinks
  expandCode?: {
    buttonLabel: string
    title: string
    closeLabel: string
    copyLabel: string
    copiedLabel: string
    onCopyRefused?: () => void
  }
  expandTable?: TableExpandLabels
}

function PhoneLink({
  number,
  phone
}: {
  number: string
  phone: NonNullable<RichTextProps['phone']>
}): ReactElement {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const href = `tel:${number.replace(/[^\d+]/g, '')}`
  const close = (): void => {
    setAnchor(null)
  }
  return (
    <>
      <a
        href={href}
        target={phone.target}
        data-testid="message-phone"
        onClick={() => phone.onAction?.('call')}
        onContextMenu={event => {
          event.preventDefault()
          setAnchor(event.currentTarget)
        }}
      >
        {number}
      </a>
      <Menu
        open={anchor !== null}
        anchorEl={anchor}
        onClose={close}
        transitionDuration={0}
      >
        <MenuItem
          component="a"
          href={href}
          target={phone.target}
          data-testid="message-phone-call"
          onClick={() => {
            phone.onAction?.('call')
            close()
          }}
        >
          <ListItemIcon>
            <Icon icon={Telephone} />
          </ListItemIcon>
          {phone.callLabel(number)}
        </MenuItem>
        <MenuItem
          data-testid="message-phone-copy"
          onClick={() => {
            void navigator.clipboard.writeText(number).catch(() => undefined)
            phone.onAction?.('copy')
            close()
          }}
        >
          <ListItemIcon>
            <Icon icon={Copy} />
          </ListItemIcon>
          {phone.copyLabel}
        </MenuItem>
      </Menu>
    </>
  )
}

type LinkTarget = ReturnType<NonNullable<RichTextProps['parseLink']>>

const isMention = (link: Element, target: LinkTarget): boolean =>
  target !== null &&
  (target.kind === 'user' || target.eventId === null) &&
  !/^https?:\/\//.test(link.textContent)

type Reader = Pick<RichTextProps, 'personName' | 'ownUserId'>

function markPill(link: Element, target: LinkTarget, reader: Reader): void {
  const mention = isMention(link, target)
  const userId = target?.kind === 'user' ? target.userId : undefined
  link.toggleAttribute(
    'data-mention-self',
    mention && userId === reader.ownUserId && userId !== undefined
  )
  const name = userId && reader.personName?.(userId)
  if (name) link.textContent = name
  link.toggleAttribute('data-mention', mention)
  if (mention) link.setAttribute('data-mention', signOf(link, userId))
}

const signOf = (link: Element, userId: string | undefined): '@' | '' =>
  userId !== undefined && !link.textContent.startsWith('@') ? '@' : ''

function markPills(
  html: string,
  parseLink: RichTextProps['parseLink'],
  reader: Reader
): string {
  if (!parseLink || !html.includes('<a')) return html
  const template = document.createElement('template')
  template.innerHTML = html
  for (const link of template.content.querySelectorAll('a[href]')) {
    markPill(link, parseLink(link.getAttribute('href') ?? ''), reader)
  }
  return template.innerHTML
}

const webLink = (
  target: EventTarget,
  parseLink: RichTextProps['parseLink']
): HTMLAnchorElement | null => {
  const link = (target as Element).closest('a')
  const href = link?.getAttribute('href') ?? ''
  return link &&
    /^https?:\/\//.test(href) &&
    !href.startsWith('https://matrix.to/') &&
    !parseLink?.(href)
    ? link
    : null
}

export function RichText({
  html,
  text,
  highlight,
  everyone = false,
  onEveryoneClick,
  onUserLinkClick,
  personName,
  ownUserId,
  onRoomLinkClick,
  parseLink,
  onWebLinkClick,
  phone,
  email,
  expandCode,
  expandTable
}: RichTextProps): ReactElement {
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const codePre = useCodeExpandPre()
  const emails = useEmailLinks(email)
  useEffect(() => {
    if (!root || !highlight) return undefined
    const marks: HTMLElement[] = []
    const nodes: Text[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.parentElement?.closest('[data-mx-spoiler]')) nodes.push(n as Text)
    }
    for (const node of nodes) {
      const ranges = findMatches(node.data, highlight)
      for (const [from, to] of [...ranges].reverse()) {
        const found = node.splitText(from)
        found.splitText(to - from)
        const mark = document.createElement('mark')
        mark.dataset.testid = 'highlight'
        found.replaceWith(mark)
        mark.append(found)
        marks.push(mark)
      }
    }
    return () => {
      marks.forEach(mark => {
        mark.replaceWith(...mark.childNodes)
      })
      root.normalize()
    }
  }, [highlight, html, root])
  const onClick = (event: MouseEvent): void => {
    const spoiler = (event.target as Element).closest('[data-mx-spoiler]')
    if (spoiler && !spoiler.hasAttribute('data-revealed')) {
      event.preventDefault()
      spoiler.setAttribute('data-revealed', '')
      return
    }
    if ((event.target as Element).closest('button[data-mention-room]')) {
      onEveryoneClick?.()
      return
    }
    const href =
      (event.target as Element).closest('a')?.getAttribute('href') ?? ''
    const link = parseLink?.(href)
    if (link?.kind === 'user' && onUserLinkClick) {
      event.preventDefault()
      onUserLinkClick(link.userId)
    } else if (link?.kind === 'room' && onRoomLinkClick) {
      event.preventDefault()
      onRoomLinkClick(link.roomId, link.eventId, link.via)
    } else if (
      !modifiedClick(event) &&
      webLink(event.target, parseLink) &&
      onWebLinkClick?.(href)
    ) {
      event.preventDefault()
    }
    emails.onClick(event)
  }
  if (html === null) {
    return (
      <>
        <Box
          component="span"
          sx={theme => ({
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            ...linkPills(theme),
            ...roomMentionStyles(theme)
          })}
          onClick={onClick}
          onContextMenu={emails.onContextMenu}
        >
          {splitLinks(text).map((part, index) =>
            typeof part === 'string' ? (
              everyone && part.split(EVERYONE).length > 1 ? (
                part
                  .split(EVERYONE)
                  .map((piece, i) =>
                    i % 2 === 1 ? (
                      <RoomPill
                        key={i}
                        text={piece}
                        asButton={onEveryoneClick !== undefined}
                      />
                    ) : (
                      piece
                    )
                  )
              ) : highlight ? (
                <Highlight key={index} text={part} query={highlight} />
              ) : (
                <PacmanText key={index} text={part} />
              )
            ) : 'email' in part ? (
              <EmailAddress key={index} address={part.email} email={email} />
            ) : 'phone' in part ? (
              phone ? (
                <PhoneLink key={index} number={part.phone} phone={phone} />
              ) : (
                part.phone
              )
            ) : (
              <a
                key={index}
                href={part.href}
                {...bareLink(part.href, part.text)}
                data-testid="message-link"
                target="_blank"
                rel="noreferrer noopener"
              >
                {part.text}
              </a>
            )
          )}
        </Box>
        {emails.menu}
      </>
    )
  }
  const marked = markPills(pacmanHtml(sanitizeMessageHtml(html)), parseLink, {
    personName,
    ownUserId
  })
  const shown = everyone
    ? pillEveryone(marked, onEveryoneClick !== undefined)
    : marked
  const formatted = (
    <Box
      ref={expandCode || expandTable ? undefined : setRoot}
      dangerouslySetInnerHTML={{ __html: shown }}
      onClick={onClick}
      onContextMenu={emails.onContextMenu}
      sx={theme => formattedStyles(theme, highlight)}
    />
  )
  if (!expandCode && !expandTable)
    return (
      <>
        {formatted}
        {emails.menu}
      </>
    )
  return (
    <Box
      ref={setRoot}
      onMouseOver={codePre.onMouseOver}
      onMouseLeave={codePre.onMouseLeave}
      sx={{ position: 'relative' }}
    >
      {formatted}
      {emails.menu}
      <Expansions
        root={root}
        html={shown}
        pre={codePre.pre}
        expandCode={expandCode}
        expandTable={expandTable}
        onClick={onClick}
        onContextMenu={emails.onContextMenu}
      />
    </Box>
  )
}
