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
}

export function RichText({ html, text }: RichTextProps): ReactElement {
  if (html === null) {
    return (
      <Box component="span" sx={{ whiteSpace: 'pre-wrap' }}>
        {text}
      </Box>
    )
  }
  return <Box dangerouslySetInnerHTML={{ __html: sanitizeMessageHtml(html) }} />
}
