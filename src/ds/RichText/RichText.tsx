// Local design system: the formatted text of a message. The HTML comes from
// other users, so it is sanitised here, with a short list of allowed tags,
// before React inserts it. Candidate for twake-ui.
import {
  type MouseEvent,
  type ReactElement,
  useEffect,
  useRef,
  useState
} from 'react'

import { Copy, Icon, Telephone } from '@linagora/twake-icons'
import { Box, ListItemIcon, Menu, MenuItem } from '@linagora/twake-mui'

import { splitLinks } from './linkify'
import { sanitizeMessageHtml } from './sanitizeMessageHtml'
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
  /** A click on a link to a room or a message, with their Matrix ids. */
  onRoomLinkClick?: (roomId: string, eventId: string | null) => void
  /** What a href points at, ids decoded; no link opens here when absent. */
  parseLink?: (
    href: string
  ) =>
    | { kind: 'user'; userId: string }
    | { kind: 'room'; roomId: string; eventId: string | null }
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

/** The pills of the people the reader named, under those names. */
function renamePills(
  html: string,
  parseLink: RichTextProps['parseLink'],
  personName: RichTextProps['personName']
): string {
  if (!parseLink || !personName || !html.includes('<a')) return html
  // A template parses without running or loading anything
  const template = document.createElement('template')
  template.innerHTML = html
  let isRenamed = false
  for (const link of template.content.querySelectorAll('a[href]')) {
    const target = parseLink(link.getAttribute('href') ?? '')
    const name = target?.kind === 'user' ? personName(target.userId) : undefined
    if (name && link.textContent !== name) {
      link.textContent = name
      isRenamed = true
    }
  }
  return isRenamed ? template.innerHTML : html
}

/** A click that asks for a new tab or window: always left to the browser. */
const modifiedClick = (event: MouseEvent): boolean =>
  event.button !== 0 ||
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  event.altKey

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
  onUserLinkClick,
  personName,
  onRoomLinkClick,
  parseLink,
  onWebLinkClick,
  phone
}: RichTextProps): ReactElement {
  const formatted = useRef<HTMLDivElement>(null)
  // The sanitised HTML is React's own string: the marks go in its text nodes
  // once it is in the page, never into the HTML that gets sanitised
  useEffect(() => {
    const root = formatted.current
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
  }, [highlight, html])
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
      onRoomLinkClick(link.roomId, link.eventId)
    } else if (
      !modifiedClick(event) &&
      webLink(event.target, parseLink) &&
      onWebLinkClick?.(href)
    ) {
      event.preventDefault()
    }
  }
  if (html === null) {
    return (
      <Box
        component="span"
        sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        onClick={onClick}
      >
        {splitLinks(text).map((part, index) =>
          typeof part === 'string' ? (
            highlight ? (
              <Highlight key={index} text={part} query={highlight} />
            ) : (
              part
            )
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
              target="_blank"
              rel="noreferrer noopener"
            >
              {part.text}
            </a>
          )
        )}
      </Box>
    )
  }
  return (
    <Box
      ref={formatted}
      dangerouslySetInnerHTML={{
        __html: renamePills(sanitizeMessageHtml(html), parseLink, personName)
      }}
      onClick={onClick}
      sx={theme => ({
        ...(highlight && {
          '& mark[data-testid="highlight"]': {
            color: 'inherit',
            fontWeight: 700,
            borderRadius: 0.5,
            backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.15)
          }
        }),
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
}
