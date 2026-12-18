import { type ReactNode } from 'react'

import {
  CalendarApp,
  CalendarToday,
  Drive,
  Icon,
  Laptop,
  Task
} from '@linagora/twake-icons'

import { Poll, TasksApp } from '../icons'
import { ROW_ICON } from './rowButton'

export interface SlashAction {
  id: string
  testId: string
  label: string
  icon: ReactNode
  needsText?: boolean
  run: (from: number, to: number, input: 'pointer' | 'keyboard') => void
}

export interface SlashSources {
  computer?: { label: string }
  drive?: { label: string; onClick: () => void }
  poll?: { label: string; onClick: () => void }
  meeting?: { label: string; onClick: (event: MouseEvent) => void }
  associateMeeting?: { label: string; onClick: (anchor: HTMLElement) => void }
  task?: { label: string; onClick: (event: MouseEvent) => void }
  taskWithAssistant?: { label: string; onClick: (text: string) => void }
}

export interface SlashEdit {
  remove: (from: number, to: number) => void
  rest: (from: number, to: number) => string
  clear: () => void
  openFile: () => void
  anchor: HTMLElement | null
}

export const clickOf = (input: 'pointer' | 'keyboard'): MouseEvent =>
  new MouseEvent('click', { detail: input === 'keyboard' ? 0 : 1 })

export function slashActionsOf(
  sources: SlashSources,
  edit: SlashEdit
): SlashAction[] {
  const glyph = (icon: typeof Laptop): ReactNode => (
    <Icon icon={icon} size={ROW_ICON} />
  )
  const action = (
    id: string,
    label: string,
    icon: typeof Laptop,
    run: (input: 'pointer' | 'keyboard') => void,
    needsText = false
  ): SlashAction => ({
    id: `action-${id}`,
    testId: `slash-action-${id}`,
    label,
    icon: glyph(icon),
    needsText,
    run: (from, to, input) => {
      edit.remove(from, to)
      run(input)
    }
  })
  const { computer, drive, poll, meeting, associateMeeting, task } = sources
  const assistant = sources.taskWithAssistant
  const list: (SlashAction | undefined)[] = [
    computer && action('computer', computer.label, Laptop, edit.openFile),
    drive && action('drive', drive.label, Drive, drive.onClick),
    poll && action('poll', poll.label, Poll, poll.onClick),
    meeting &&
      action('meeting', meeting.label, CalendarApp, input => {
        meeting.onClick(clickOf(input))
      }),
    associateMeeting &&
      action('associate-meeting', associateMeeting.label, CalendarToday, () => {
        if (edit.anchor) associateMeeting.onClick(edit.anchor)
      }),
    task &&
      action('task', task.label, TasksApp, input => {
        task.onClick(clickOf(input))
      }),
    assistant && {
      id: 'action-assistant-task',
      testId: 'slash-action-assistant-task',
      label: assistant.label,
      icon: glyph(Task),
      needsText: true,
      run: (from, to) => {
        const text = edit.rest(from, to)
        edit.clear()
        assistant.onClick(text)
      }
    }
  ]
  return list.filter((each): each is SlashAction => each !== undefined)
}
