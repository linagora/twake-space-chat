// Local design system: a task of Twake Tasks under the message that links
// it: its key, title and whether it is done, a line of what is known of its
// estimate and due date, and its section and assignees, which the reader may
// change where Tasks lets them. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { TaskField, type TaskFieldMenu, type TaskFieldProps } from './TaskField'

export interface TaskCardProps {
  /** Where the task opens, in Tasks. */
  href: string
  taskKey: string
  title: string
  /** The section of the task; null: it is in none. */
  status: string | null
  done: boolean
  /** « Completed », in the language of the reader. */
  doneLabel: string
  assignees: readonly string[]
  /** « Due Dec 24 », in the language of the reader; null: no date. */
  due: string | null
  /** « Estimate 2 days », in the language of the reader; null: unknown. */
  estimate?: string | null
  /** The words of the card, in the language of the reader. */
  labels: {
    open: string
    section: string
    assignees: string
    noSection: string
    nobody: string
  }
  /**
   * Where the reader may change the section or the assignees: the field is
   * a button that opens this menu. Absent: the value is shown as text, and
   * a field with no value is not shown.
   */
  sectionMenu?: TaskFieldMenu
  assigneesMenu?: TaskFieldMenu
}

const WIDTH = 320

/** The state of the task, drawn only: a ring, filled with a tick once done. */
function DoneMark({ done }: { done: boolean }): ReactElement {
  return (
    <Box
      aria-hidden
      sx={theme => ({
        flexShrink: 0,
        width: 20,
        height: 20,
        mt: '2px',
        borderRadius: '50%',
        border: 2,
        borderColor: done
          ? theme.vars.palette.success.main
          : theme.vars.palette.text.secondary,
        backgroundColor: done ? theme.vars.palette.success.main : undefined,
        color: theme.vars.palette.success.contrastText,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      {done ? <Icon icon={Check} size={14} /> : null}
    </Box>
  )
}

/**
 * The estimate and the due date on one line, nothing where none is known.
 * Plain text: the spaces inside a part are non-breaking, so the one break
 * point is the normal space after the dot, never inside « Due Dec 24 ».
 */
function DetailLine({
  estimate,
  due
}: Pick<TaskCardProps, 'estimate' | 'due'>): ReactElement | null {
  const parts = [estimate, due].filter((part): part is string => !!part)
  if (parts.length === 0) return null
  return (
    <Typography
      variant="caption"
      sx={theme => ({
        color: theme.vars.palette.text.secondary,
        overflowWrap: 'anywhere'
      })}
    >
      {parts.map(part => part.replace(/ /g, ' ')).join(' · ')}
    </Typography>
  )
}

/** A field shows where it has a value, or a menu to choose one. */
function fieldsOf({
  status,
  assignees,
  labels,
  sectionMenu,
  assigneesMenu
}: Pick<
  TaskCardProps,
  'status' | 'assignees' | 'labels' | 'sectionMenu' | 'assigneesMenu'
>): TaskFieldProps[] {
  return [
    status !== null || sectionMenu
      ? {
          testId: 'task-field-section',
          label: labels.section,
          value: status ?? labels.noSection,
          menu: sectionMenu
        }
      : null,
    assignees.length > 0 || assigneesMenu
      ? {
          testId: 'task-field-assignees',
          label: labels.assignees,
          value: assignees.length > 0 ? assignees.join(', ') : labels.nobody,
          menu: assigneesMenu
        }
      : null
  ].filter(field => field !== null)
}

/**
 * A task as a card: the title and « Open » are links to Tasks in a new tab,
 * the fields under them are buttons or text; no button sits in a link.
 *
 * How it works: pure props, already in the language of the reader. The
 * colours come from `theme.vars` so that the card follows the dark scheme.
 *
 * Used by: ui/TaskCardOf.
 */
export function TaskCard({
  href,
  taskKey,
  title,
  status,
  done,
  doneLabel,
  assignees,
  due,
  estimate = null,
  labels,
  sectionMenu,
  assigneesMenu
}: TaskCardProps): ReactElement {
  const fields = fieldsOf({
    status,
    assignees,
    labels,
    sectionMenu,
    assigneesMenu
  })
  return (
    <Box
      data-testid="task-card"
      sx={theme => ({
        mt: 1,
        width: WIDTH,
        maxWidth: '100%',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 1.25,
        p: 1.5,
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      <Box
        sx={{
          display: 'grid',
          // The key, « Completed » and « Open » share the first line; the
          // title and the detail line under it take the whole width.
          // The DOM keeps the order of reading: key, title, then « Open ».
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gridTemplateAreas: '"meta open" "body body"',
          alignItems: 'center',
          columnGap: 1,
          rowGap: 0.25
        }}
      >
        <Box
          sx={{
            gridArea: 'meta',
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: 1,
            minWidth: 0
          }}
        >
          <Typography
            variant="caption"
            sx={theme => ({
              color: theme.vars.palette.text.secondary,
              overflowWrap: 'anywhere'
            })}
          >
            {taskKey}
          </Typography>
          {done ? (
            <Typography
              variant="caption"
              sx={theme => ({ color: theme.vars.palette.success.main })}
            >
              {doneLabel}
            </Typography>
          ) : null}
        </Box>
        <Box
          sx={{
            gridArea: 'body',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 1.25,
            minWidth: 0
          }}
        >
          <DoneMark done={done} />
          <Box sx={{ flex: 1, minWidth: 0, display: 'grid', gap: 0.25 }}>
            <Box
              component="a"
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              data-testid="task-card-link"
              aria-label={done ? `${title}, ${doneLabel}` : undefined}
              sx={theme => ({
                // `&&`: out-ranks the blue `& a` of the message bubble
                '&&': { color: theme.vars.palette.text.primary },
                textDecoration: 'none'
              })}
            >
              <Typography
                variant="subtitle2"
                component="span"
                sx={{
                  fontWeight: 600,
                  overflowWrap: 'break-word',
                  textDecoration: done ? 'line-through' : 'none'
                }}
              >
                {title}
              </Typography>
            </Box>
            <DetailLine estimate={estimate} due={due} />
          </Box>
        </Box>
        <Box
          component="a"
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          data-testid="task-card-open"
          sx={theme => ({
            gridArea: 'open',
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 24,
            px: 0.5,
            typography: 'body2',
            fontWeight: 500,
            '&&': { color: theme.vars.palette.primary.main },
            textDecoration: 'none',
            [CAN_HOVER]: { '&:hover': { textDecoration: 'underline' } }
          })}
        >
          {labels.open}
        </Box>
      </Box>
      {fields.length > 0 ? (
        <Box
          sx={{
            display: 'grid',
            // One label column for every field (subgrid in TaskField) so
            // that the values start at the same x; `minmax(0, 1fr)` lets a
            // long value shrink to an ellipsis instead of pushing the card.
            gridTemplateColumns: 'max-content minmax(0, 1fr) auto',
            columnGap: 1,
            rowGap: 0.75,
            minWidth: 0
          }}
        >
          {fields.map(field => (
            <TaskField key={field.testId} {...field} />
          ))}
        </Box>
      ) : null}
    </Box>
  )
}
