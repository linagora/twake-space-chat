// Local design system: the Markdown of a message on one line, drawn with its
// marks (bold, italic, struck, underlined, code) and without its signs: the
// preview of a room in the list. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { parseInlineMarkdown } from './parseInlineMarkdown'

export function InlineMarkdown({ text }: { text: string }): ReactElement {
  return (
    <>
      {parseInlineMarkdown(text).map((run, index) =>
        run.bold || run.italic || run.strike || run.underline || run.code ? (
          <Box
            key={index}
            component={run.code ? 'code' : 'span'}
            sx={{
              fontWeight: run.bold ? 700 : undefined,
              fontStyle: run.italic ? 'italic' : undefined,
              textDecoration:
                [run.strike && 'line-through', run.underline && 'underline']
                  .filter(Boolean)
                  .join(' ') || undefined,
              ...(run.code && {
                fontFamily:
                  'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                fontSize: '0.9em'
              })
            }}
          >
            {run.text}
          </Box>
        ) : (
          run.text
        )
      )}
    </>
  )
}
