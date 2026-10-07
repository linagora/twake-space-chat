// Local design system: the formatted text of a message. The HTML comes from
// other users, so it is sanitised here, with a short list of allowed tags,
// before React inserts it. Candidate for twake-ui.
import { type MouseEvent, type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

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
}

const USER_LINK = /^https:\/\/matrix\.to\/#\/(@[^/?]+)/
// ponytail: room ids only; an alias (#room:server) still opens matrix.to
const ROOM_LINK =
  /^https:\/\/matrix\.to\/#\/((?:!|%21)[^/?]+)(?:\/((?:\$|%24)[^/?]+))?/

export function RichText({
  html,
  text,
  onUserLinkClick,
  onRoomLinkClick
}: RichTextProps): ReactElement {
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
  if (html === null) {
    return (
      <Box
        component="span"
        sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        onClick={onClick}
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
      </Box>
    )
  }
  return (
    <Box
      dangerouslySetInnerHTML={{ __html: sanitizeMessageHtml(html) }}
      onClick={onClick}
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
  )
}
