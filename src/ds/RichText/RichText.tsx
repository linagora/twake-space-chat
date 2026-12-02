// Local design system: the formatted text of a message. The HTML comes from
// other users, so it is sanitised here, with a short list of allowed tags,
// before React inserts it. Candidate for twake-ui.
import { type MouseEvent, type ReactElement, useEffect, useState } from 'react'

import { Copy, Icon, Telephone } from '@linagora/twake-icons'
import { Box, ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { mentionLink, mentionPill, ownMentionLink } from '@/ds/mentionPill'

import {
  CodeExpandButton,
  CodeExpandDialog,
  useCodeExpandPre
} from './CodeExpand'
import { EmailAddress, type EmailLinks, useEmailLinks } from './EmailLinks'
import { bareLink, linkPills } from './linkPill'
import { splitLinks } from './linkify'
import { modifiedClick } from './modifiedClick'
import { sanitizeMessageHtml } from './sanitizeMessageHtml'
import { tableStyles } from './tableStyles'
import { Highlight } from '../Highlight/Highlight'
import { findMatches } from '../Highlight/findMatches'

export interface RichTextProps {
  /** Untrusted HTML, sanitised here; plain `text` when null. */
  html: string | null
  text: string
  /** The words of a search, marked in the text (bold, as in the lists). */
  highlight?: string
  /** A click on a link to a person (a mention pill), with their Matrix id. */
  onUserLinkClick?: (userId: string) => void
  /**
   * The name the reader gave a person: their pills show it in place of the
   * text the sender wrote; undefined keeps that text. Needs `parseLink`.
   */
  personName?: (userId: string) => string | undefined
  /** The reader: their own pills are orange; unknown, all are blue. */
  ownUserId?: string
  /** « @room » is the pill of everyone in the room: set when it was meant. */
  everyone?: boolean
  /** A click on a link to a room or a message, with their Matrix ids. */
  onRoomLinkClick?: (
    roomId: string,
    eventId: string | null,
    via: readonly string[]
  ) => void
  /** What a href points at, ids decoded; no link opens here when absent. */
  parseLink?: (href: string) =>
    | { kind: 'user'; userId: string }
    | {
        kind: 'room'
        roomId: string
        eventId: string | null
        via: readonly string[]
      }
    | null
  /**
   * A click on a web link, before the browser follows it: true when the
   * caller opened it elsewhere (a call in the window of Twake Space), and
   * the link is then not followed.
   */
  onWebLinkClick?: (href: string) => boolean
  /**
   * Phone numbers of a plain text become tel: links with a menu (right click
   * or Shift+F10) to call or copy; plain text when absent.
   */
  phone?: {
    callLabel: (number: string) => string
    copyLabel: string
    onAction?: (action: 'call' | 'copy') => void
  }
  /**
   * E-mail addresses, bare or mailto: links, write to the address on a click;
   * their menu (right click or Shift+F10) composes or opens Mail. Absent:
   * an address of a plain text is text, a mailto: link an ordinary link.
   */
  email?: EmailLinks
  /**
   * The expand button of a code block, shown while the pointer is over it;
   * it opens the code in a windowed full screen. Absent: no button.
   */
  expandCode?: {
    /** The name of the button. */
    buttonLabel: string
    /** The title of the window it opens. */
    title: string
    closeLabel: string
    /** The name of the Copy button of the window, then once it copied. */
    copyLabel: string
    copiedLabel: string
    /** The browser refused the copy: the caller says it (a toast). */
    onCopyRefused?: () => void
  }
}

/** A phone number: a tel: link, and a menu to call or copy it. */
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
        data-testid="message-phone"
        onClick={() => phone.onAction?.('call')}
        onContextMenu={event => {
          event.preventDefault()
          setAnchor(event.currentTarget)
        }}
      >
        {number}
      </a>
      <Menu open={anchor !== null} anchorEl={anchor} onClose={close}>
        <MenuItem
          component="a"
          href={href}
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

/**
 * A link that names a person or a room: a pill. Not one to a message, nor
 * an address pasted as it is (its text is a link, as `mentionOfLink` of the
 * send reads it).
 */
const isMention = (link: Element, target: LinkTarget): boolean =>
  target !== null &&
  (target.kind === 'user' || target.eventId === null) &&
  !/^https?:\/\//.test(link.textContent)

type Reader = Pick<RichTextProps, 'personName' | 'ownUserId'>

/**
 * A link marked as a pill, a person the reader named under that name, the
 * reader themself marked `data-mention-self` (drawn orange).
 */
function markPill(link: Element, target: LinkTarget, reader: Reader): void {
  // On the text the sender wrote, before a name of the reader replaces it
  const mention = isMention(link, target)
  link.toggleAttribute('data-mention', mention)
  const userId = target?.kind === 'user' ? target.userId : undefined
  link.toggleAttribute(
    'data-mention-self',
    mention && userId !== undefined && userId === reader.ownUserId
  )
  const name = userId === undefined ? undefined : reader.personName?.(userId)
  if (name) link.textContent = name
}

/** The links to people and rooms as pills, under the names of the reader. */
function markPills(
  html: string,
  parseLink: RichTextProps['parseLink'],
  reader: Reader
): string {
  if (!parseLink || !html.includes('<a')) return html
  // A template parses without running or loading anything
  const template = document.createElement('template')
  template.innerHTML = html
  for (const link of template.content.querySelectorAll('a[href]')) {
    markPill(link, parseLink(link.getAttribute('href') ?? ''), reader)
  }
  return template.innerHTML
}

const EVERYONE_TEST = /(^|\s)@room(?![\p{L}\p{N}_])/u
const EVERYONE = /(^|\s)(@room)(?![\p{L}\p{N}_])/gu

/** « @room » in the text, outside links and code, drawn as a pill. */
function pillEveryone(html: string): string {
  if (!html.includes('@room')) return html
  const template = document.createElement('template')
  template.innerHTML = html
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT
  )
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest('a, code, pre')) nodes.push(n as Text)
  }
  for (const node of nodes) {
    const parts = node.data.split(EVERYONE)
    if (parts.length === 1) continue
    // split with two groups: text, space, « @room », text, ...
    const fragment = document.createDocumentFragment()
    for (let i = 0; i < parts.length; i += 3) {
      fragment.append((parts[i] ?? '') + (parts[i + 1] ?? ''))
      if (parts[i + 2]) {
        const pill = document.createElement('span')
        pill.dataset.mentionRoom = ''
        pill.textContent = parts[i + 2] ?? ''
        fragment.append(pill)
      }
    }
    node.replaceWith(fragment)
  }
  return template.innerHTML
}

/** A link to the web, not to a person, a room or a message opened here. */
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
  onUserLinkClick,
  personName,
  ownUserId,
  onRoomLinkClick,
  parseLink,
  onWebLinkClick,
  phone,
  email,
  expandCode
}: RichTextProps): ReactElement {
  // A state, not a ref: the expand button of a code block is placed against
  // it, and renders on mouse over, after the box is in the page
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const codePre = useCodeExpandPre()
  const [expandedCode, setExpandedCode] = useState<string | null>(null)
  const emails = useEmailLinks(email)
  // The sanitised HTML is React's own string: the marks go in its text nodes
  // once it is in the page, never into the HTML that gets sanitised
  useEffect(() => {
    if (!root || !highlight) return undefined
    const marks: HTMLElement[] = []
    const nodes: Text[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      // A spoiler stays hidden: a mark would give it away
      if (!n.parentElement?.closest('[data-mx-spoiler]')) nodes.push(n as Text)
    }
    for (const node of nodes) {
      const ranges = findMatches(node.data, highlight)
      // From the end, so the offsets of the ranges before stay right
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
  // A link to a person, a room or a message opens here, not matrix.to
  const onClick = (event: MouseEvent): void => {
    const spoiler = (event.target as Element).closest('[data-mx-spoiler]')
    if (spoiler && !spoiler.hasAttribute('data-revealed')) {
      event.preventDefault()
      spoiler.setAttribute('data-revealed', '')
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
    // Any other link than a mailto: one is left as it is
    emails.onClick(event)
  }
  // The menu outside the box: a click in it bubbles through React to the
  // box, and « Open in Mail » (a mailto: link without Twake Mail) would
  // compose instead of opening
  if (html === null) {
    return (
      <>
        <Box
          component="span"
          sx={theme => ({
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            ...linkPills(theme),
            '& [data-mention-room]': mentionPill(theme)
          })}
          onClick={onClick}
          onContextMenu={emails.onContextMenu}
        >
          {splitLinks(text).map((part, index) =>
            typeof part === 'string' ? (
              everyone && EVERYONE_TEST.test(part) ? (
                part.split(EVERYONE).map((piece, i) =>
                  i % 3 === 2 ? (
                    <span key={i} data-mention-room="">
                      {piece}
                    </span>
                  ) : (
                    piece
                  )
                )
              ) : highlight ? (
                <Highlight key={index} text={part} query={highlight} />
              ) : (
                part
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
              // As the links of a formatted message: outside the app, without
              // handing it to the target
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
  const formatted = (
    <Box
      // With the expand button the wrapper is the root (it holds the text)
      ref={expandCode ? undefined : setRoot}
      dangerouslySetInnerHTML={{
        __html: (everyone ? pillEveryone : (h: string) => h)(
          markPills(sanitizeMessageHtml(html), parseLink, {
            personName,
            ownUserId
          })
        )
      }}
      onClick={onClick}
      onContextMenu={emails.onContextMenu}
      sx={theme => ({
        ...(highlight && {
          '& mark[data-testid="highlight"]': {
            color: 'inherit',
            fontWeight: 700,
            borderRadius: 0.5,
            backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.15)
          }
        }),
        // A web link, an address, a number: a pill with its icon
        ...linkPills(theme),
        ...tableStyles,
        // A person or a room to open, its block stronger on hover; it wins
        // over the colour of the links of the bubble
        '& a[data-mention]': mentionLink(theme),
        // After it, and more specific: wins over the blue, hover included
        '& a[data-mention][data-mention-self]': ownMentionLink(theme),
        // As a pill of a person, but nothing to open
        '& [data-mention-room]': mentionPill(theme),
        // A spoiler is a block of the colour of the text until revealed
        '& [data-mx-spoiler]:not([data-revealed]):not(:focus)': {
          color: 'transparent',
          backgroundColor: 'text.primary',
          borderRadius: 0.5,
          cursor: 'pointer',
          userSelect: 'none',
          '& *': { color: 'transparent', visibility: 'hidden' }
        }
      })}
    />
  )
  if (!expandCode)
    return (
      <>
        {formatted}
        {emails.menu}
      </>
    )
  // The expand button floats over a code block of the message, placed
  // against this wrapper; the window it opens is kept by the message,
  // not by the hover (moving onto it does not unhover the block)
  return (
    <Box
      ref={setRoot}
      onMouseOver={codePre.onMouseOver}
      onMouseLeave={codePre.onMouseLeave}
      sx={{ position: 'relative' }}
    >
      {formatted}
      {emails.menu}
      {codePre.pre && root ? (
        <CodeExpandButton
          pre={codePre.pre}
          host={root}
          label={expandCode.buttonLabel}
          onOpen={setExpandedCode}
        />
      ) : null}
      {expandedCode !== null ? (
        <CodeExpandDialog
          code={expandedCode}
          title={expandCode.title}
          closeLabel={expandCode.closeLabel}
          copyLabel={expandCode.copyLabel}
          copiedLabel={expandCode.copiedLabel}
          onCopyRefused={expandCode.onCopyRefused}
          onClose={() => {
            setExpandedCode(null)
          }}
        />
      ) : null}
    </Box>
  )
}
