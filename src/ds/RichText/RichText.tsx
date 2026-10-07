// Local design system: the formatted text of a message. The HTML comes from
// other users, so it is sanitised here, with a short list of allowed tags,
// before React inserts it. Candidate for twake-ui.
import {
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'

import { Box, Popper } from '@linagora/twake-mui'

import { splitLinks } from './linkify'
import { sanitizeMessageHtml } from './sanitizeMessageHtml'

export interface RichTextProps {
  /** Untrusted HTML, sanitised here; plain `text` when null. */
  html: string | null
  text: string
  /** A click on a link to a person (a mention pill), with their Matrix id. */
  onUserLinkClick?: (userId: string) => void
  /** A click on a link to a room or a message, with their Matrix ids. */
  onRoomLinkClick?: (roomId: string, eventId: string | null) => void
  /**
   * What a web link leads to, shown over it after a short hover or on
   * keyboard focus, without following it. No preview when absent.
   */
  renderLinkPreview?: (href: string) => ReactNode
}

/** Before a preview opens: a pointer passing by does not ask for one. */
const OPEN_DELAY = 500
/** Before it closes: time to move the pointer onto it. */
const CLOSE_DELAY = 200

/** A link to the web, not to a person or a room of Matrix. */
const webLink = (target: EventTarget): HTMLAnchorElement | null => {
  const link = (target as Element).closest('a')
  const href = link?.getAttribute('href') ?? ''
  return link &&
    /^https?:\/\//.test(href) &&
    !href.startsWith('https://matrix.to/')
    ? link
    : null
}

/**
 * The preview of the web link under the pointer or the focus, hoverable and
 * dismissed by Escape (WCAG 1.4.13).
 */
function useLinkPreview(isEnabled: boolean): {
  link: HTMLAnchorElement | null
  tooltipId: string
  handlers: {
    onMouseOver: (event: MouseEvent) => void
    onMouseOut: (event: MouseEvent) => void
    onFocus: (event: FocusEvent) => void
    onBlur: (event: FocusEvent) => void
  }
  keepOpen: () => void
  close: () => void
} {
  const [link, setLink] = useState<HTMLAnchorElement | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tooltipId = useId()
  const later = (action: () => void, delay: number): void => {
    clearTimeout(timer.current)
    timer.current = setTimeout(action, delay)
  }
  const keepOpen = (): void => {
    clearTimeout(timer.current)
  }
  const close = (): void => {
    later(() => {
      setLink(null)
    }, CLOSE_DELAY)
  }
  const open = (target: EventTarget, delay: number): void => {
    const next = isEnabled ? webLink(target) : null
    if (!next) return
    if (next === link) {
      keepOpen()
      return
    }
    later(() => {
      setLink(next)
    }, delay)
  }
  useEffect(() => {
    if (!link) return undefined
    link.setAttribute('aria-describedby', tooltipId)
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setLink(null)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      link.removeAttribute('aria-describedby')
      document.removeEventListener('keydown', onKey)
    }
  }, [link, tooltipId])
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    []
  )
  return {
    link,
    tooltipId,
    handlers: {
      onMouseOver: event => {
        open(event.target, OPEN_DELAY)
      },
      onMouseOut: event => {
        if (webLink(event.target)) close()
      },
      onFocus: event => {
        // ponytail: :focus-visible only, a click on the link does not open it
        if (event.target.matches(':focus-visible')) open(event.target, 0)
      },
      onBlur: () => {
        clearTimeout(timer.current)
        setLink(null)
      }
    },
    keepOpen,
    close
  }
}

const USER_LINK = /^https:\/\/matrix\.to\/#\/(@[^/?]+)/
// ponytail: room ids only; an alias (#room:server) still opens matrix.to
const ROOM_LINK =
  /^https:\/\/matrix\.to\/#\/((?:!|%21)[^/?]+)(?:\/((?:\$|%24)[^/?]+))?/

export function RichText({
  html,
  text,
  onUserLinkClick,
  onRoomLinkClick,
  renderLinkPreview
}: RichTextProps): ReactElement {
  const preview = useLinkPreview(renderLinkPreview !== undefined)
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
    const userId = USER_LINK.exec(href)?.[1]
    if (userId && onUserLinkClick) {
      event.preventDefault()
      onUserLinkClick(decodeURIComponent(userId))
      return
    }
    const [, roomId, eventId] = ROOM_LINK.exec(href) ?? []
    if (roomId && onRoomLinkClick) {
      event.preventDefault()
      onRoomLinkClick(
        decodeURIComponent(roomId),
        eventId ? decodeURIComponent(eventId) : null
      )
    }
  }
  const popper =
    preview.link && renderLinkPreview ? (
      <Popper
        open
        anchorEl={preview.link}
        placement="top-start"
        id={preview.tooltipId}
        role="tooltip"
        sx={{ zIndex: 'tooltip' }}
        onMouseEnter={preview.keepOpen}
        onMouseLeave={preview.close}
      >
        {renderLinkPreview(preview.link.href)}
      </Popper>
    ) : null
  if (html === null) {
    return (
      <Box
        component="span"
        sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        onClick={onClick}
        {...preview.handlers}
      >
        {splitLinks(text).map((part, index) =>
          typeof part === 'string' ? (
            part
          ) : (
            // As the links of a formatted message: outside the app, without
            // handing it to the target
            <a
              key={index}
              href={part.href}
              target="_blank"
              rel="noreferrer noopener"
            >
              {part.href}
            </a>
          )
        )}
        {popper}
      </Box>
    )
  }
  return (
    <>
      <Box
        dangerouslySetInnerHTML={{ __html: sanitizeMessageHtml(html) }}
        onClick={onClick}
        {...preview.handlers}
        sx={{
          // A spoiler is a block of the colour of the text until revealed
          '& [data-mx-spoiler]:not([data-revealed]):not(:focus)': {
            color: 'transparent',
            backgroundColor: 'text.primary',
            borderRadius: 0.5,
            cursor: 'pointer',
            userSelect: 'none',
            '& *': { color: 'transparent', visibility: 'hidden' }
          }
        }}
      />
      {popper}
    </>
  )
}
