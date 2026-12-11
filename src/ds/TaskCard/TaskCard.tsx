// Local design system: a task of Twake Tasks under the message that links it:
// its title, key and status, whether it is done, who it is assigned to and
// when it is due. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export interface TaskCardProps {
  /** Where the task opens, in Tasks. */
  href: string
  taskKey: string
  title: string
  /** The column of the task; null: it is in none. */
  status: string | null
  done: boolean
  /** « Completed », in the language of the reader. */
  doneLabel: string
  assignees: readonly string[]
  /** « Due Dec 24 », in the language of the reader; null: no date. */
  due: string | null
}

const WIDTH = 320

/**
 * A task as a card, the whole card a link that opens it in a new tab.
 *
 * How it works: pure props, already in the language of the reader. The
 * colours come from `theme.vars` so that the card follows the dark scheme.
 *
 * Used by: ui/TaskCards.
 */
export function TaskCard({
  href,
  taskKey,
  title,
  status,
  done,
  doneLabel,
  assignees,
  due
}: TaskCardProps): ReactElement {
  const details = [
    assignees.length > 0 ? assignees.join(', ') : null,
    due
  ].filter(Boolean)
  return (
    <Box
      data-testid="task-card"
      sx={theme => ({
        mt: 1,
        width: WIDTH,
        maxWidth: '100%',
        overflow: 'hidden',
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      {/* The whole card is the link, as the preview of a web page */}
      <Box
        component="a"
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        data-testid="task-card-link"
        sx={{
          display: 'grid',
          gap: 0.25,
          p: 1.5,
          color: 'inherit',
          textDecoration: 'none'
        }}
      >
        <Box sx={{ display: 'flex', gap: 1, minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {taskKey}
          </Typography>
          {status ? (
            <Typography variant="caption" color="text.secondary" noWrap>
              {status}
            </Typography>
          ) : null}
        </Box>
        <Typography
          variant="subtitle2"
          component="div"
          sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
        >
          {title}
        </Typography>
        {done ? (
          <Typography variant="caption" color="success.main">
            {doneLabel}
          </Typography>
        ) : null}
        {details.map(line => (
          <Typography
            key={line}
            variant="caption"
            color="text.secondary"
            sx={{ overflowWrap: 'anywhere' }}
          >
            {line}
          </Typography>
        ))}
      </Box>
    </Box>
  )
}
