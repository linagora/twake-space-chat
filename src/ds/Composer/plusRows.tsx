// The rows of the « + » menu: one per source the composer was given, in the
// order of the designers' prototype (2026-12-16). A source that does not
// exist is not listed (never a dead row).
import { type ComponentProps } from 'react'

import { CalendarApp, Drive, type Icon, Laptop } from '@linagora/twake-icons'

import { findMatches } from '@/ds/Highlight/findMatches'

import { Poll, TasksApp } from '../icons'
import { clickOf } from './slashActions'

/** What a source gives the « + »: the title, the subtitle, what it does. */
export interface PlusSource {
  /** The title of its row. */
  label: string
  /** The whole subtitle: « Twake Drive • Attach a file from your drive ». */
  description: string
  onClick: (event: MouseEvent) => void
}

/** A source whose action opens a dialog and needs no event. */
export type PlusDialogSource = Omit<PlusSource, 'onClick'> & {
  onClick: () => void
}

/** The sources, as the composer's props name them. */
export interface PlusSources {
  computer?: PlusSource
  drive?: PlusDialogSource
  poll?: PlusDialogSource
  meeting?: PlusSource
  task?: PlusSource
}

/** One row of the panel. */
export interface PlusRow {
  /** The static test id of the row, today's: `composer-drive`. */
  id: string
  title: string
  description: string
  icon: ComponentProps<typeof Icon>['icon']
  /** The icon of an app is coloured already; the others sit on a tint. */
  isApp: boolean
  /** `keyboard` when the row ran from the search. */
  run: (input: 'pointer' | 'keyboard') => void
}

/** The rows of the sources, in order, each only with its source. */
export function plusRowsOf(sources: PlusSources): PlusRow[] {
  const row = (
    id: string,
    source: PlusSource | undefined,
    icon: PlusRow['icon'],
    isApp: boolean
  ): PlusRow[] =>
    source
      ? [
          {
            id: `composer-${id}`,
            title: source.label,
            description: source.description,
            icon,
            isApp,
            run: input => {
              source.onClick(clickOf(input))
            }
          }
        ]
      : []
  return [
    ...row('computer', sources.computer, Laptop, false),
    ...row('drive', sources.drive, Drive, true),
    ...row('poll', sources.poll, Poll, false),
    ...row('meeting', sources.meeting, CalendarApp, true),
    ...row('task', sources.task, TasksApp, true)
  ]
}

/** The rows whose title or subtitle holds the query, case and accents apart. */
export function filterRows(
  rows: readonly PlusRow[],
  query: string
): readonly PlusRow[] {
  if (query.trim() === '') return rows
  return rows.filter(
    row =>
      findMatches(row.title, query).length > 0 ||
      findMatches(row.description, query).length > 0
  )
}
