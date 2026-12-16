// The app actions « / » offers after the block formats (Clément, 2026-12-09):
// the items of the « + », « Associate a meeting », « Create a task », and
// « Create a task with the assistant ».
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

/** One action of the list: what it shows, and what picking it does. */
export interface SlashAction {
  id: string
  /** The static test id of its row (analytics capture). */
  testId: string
  label: string
  icon: ReactNode
  /** Listed only while the composer holds a text besides the « /query ». */
  needsText?: boolean
  /** `from`–`to` is the « /query » typed. */
  run: (from: number, to: number, input: 'pointer' | 'keyboard') => void
}

/** What the composer was given to do, as its props name it. */
export interface SlashSources {
  computer?: { label: string }
  drive?: { label: string; onClick: () => void }
  poll?: { label: string; onClick: () => void }
  meeting?: { label: string; onClick: (event: MouseEvent) => void }
  associateMeeting?: { label: string; onClick: (anchor: HTMLElement) => void }
  task?: { label: string; onClick: (event: MouseEvent) => void }
  taskWithAssistant?: { label: string; onClick: (text: string) => void }
}

/** What the composer does around an action. */
export interface SlashEdit {
  /** Takes the « /query » out of the text. */
  remove: (from: number, to: number) => void
  /** The whole message without the « /query », trimmed. */
  rest: (from: number, to: number) => string
  /** Empties the composer, as after a send, sending nothing. */
  clear: () => void
  openFile: () => void
  /** What the menu of « Associate a meeting » opens under. */
  anchor: HTMLElement | null
}

/**
 * A click as the handlers of the buttons read it: no detail (0) is the
 * keyboard, any other the pointer (`inputOf`, for the analytics).
 */
export const clickOf = (input: 'pointer' | 'keyboard'): MouseEvent =>
  new MouseEvent('click', { detail: input === 'keyboard' ? 0 : 1 })

/**
 * The actions the composer offers, in order, each only with its source.
 * Picked, an action takes the « /query » out and runs what its other entry
 * point runs; « with the assistant » clears the composer instead.
 *
 * Used by: Composer, through `withSlashFormats`.
 */
export function slashActionsOf(
  sources: SlashSources,
  edit: SlashEdit
): SlashAction[] {
  const glyph = (icon: typeof Laptop): ReactNode => (
    <Icon icon={icon} size={ROW_ICON} />
  )
  // Takes the « /query » out, then runs the action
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
