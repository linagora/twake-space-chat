// Local design system: the formatted text of a message. The HTML comes from
// other users, so it is sanitised here, with a short list of allowed tags,
// before React inserts it. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { sanitizeMessageHtml } from './sanitizeMessageHtml'

export interface RichTextProps {
  /** Untrusted HTML, sanitised here; plain `text` when null. */
  html: string | null
  text: string
  /** A click on a link to a person (a mention pill), with their Matrix id. */
  onUserLinkClick?: (userId: string) => void
}

const USER_LINK = /^https:\/\/matrix\.to\/#\/(@[^/?]+)/

export function RichText({
  html,
  text,
  onUserLinkClick
}: RichTextProps): ReactElement {
  if (html === null) {
    return (
      <Box component="span" sx={{ whiteSpace: 'pre-wrap' }}>
        {text}
      </Box>
    )
  }
  return (
    <Box
      dangerouslySetInnerHTML={{ __html: sanitizeMessageHtml(html) }}
      onClick={event => {
        const link = (event.target as Element).closest('a')
        const userId = USER_LINK.exec(link?.getAttribute('href') ?? '')?.[1]
        if (!userId || !onUserLinkClick) return
        // A mention opens the profile here, not matrix.to
        event.preventDefault()
        onUserLinkClick(decodeURIComponent(userId))
      }}
    />
  )
}
