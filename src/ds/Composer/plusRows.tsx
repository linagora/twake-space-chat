import { type ComponentProps } from 'react'

import { CalendarApp, Drive, type Icon } from '@linagora/twake-icons'

import { findMatches } from '@/ds/Highlight/findMatches'

import { TasksApp } from '../icons'
import { DeviceApp, PollApp } from './plusAppIcons'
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
  run: (input: 'pointer' | 'keyboard') => void
}

export function plusRowsOf(sources: PlusSources): PlusRow[] {
  const row = (
    id: string,
    source: PlusSource | undefined,
    icon: PlusRow['icon']
  ): PlusRow[] =>
    source
      ? [
          {
            id: `composer-${id}`,
            title: source.label,
            description: source.description,
            icon,
            run: input => {
              source.onClick(clickOf(input))
            }
          }
        ]
      : []
  return [
    ...row('computer', sources.computer, DeviceApp),
    ...row('drive', sources.drive, Drive),
    ...row('poll', sources.poll, PollApp),
    ...row('meeting', sources.meeting, CalendarApp),
    ...row('task', sources.task, TasksApp)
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
