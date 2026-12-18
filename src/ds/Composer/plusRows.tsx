import { type ComponentProps } from 'react'

import { CalendarApp, Drive, type Icon, Laptop } from '@linagora/twake-icons'

import { findMatches } from '@/ds/Highlight/findMatches'

import { Poll, TasksApp } from '../icons'
import { clickOf } from './slashActions'

export interface PlusSource {
  label: string
  description: string
  onClick: (event: MouseEvent) => void
}

export type PlusDialogSource = Omit<PlusSource, 'onClick'> & {
  onClick: () => void
}

export interface PlusSources {
  computer?: PlusSource
  drive?: PlusDialogSource
  poll?: PlusDialogSource
  meeting?: PlusSource
  task?: PlusSource
}

export interface PlusRow {
  id: string
  title: string
  description: string
  icon: ComponentProps<typeof Icon>['icon']
  isApp: boolean
  run: (input: 'pointer' | 'keyboard') => void
}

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
