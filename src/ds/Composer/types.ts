import { type ReactNode } from 'react'

export interface ComposerSuggestion {
  id: string
  label: string
  detail?: string
  avatar?: ReactNode
  insert?: string
  testId?: string
  run?: (from: number, to: number, input: 'keyboard' | 'pointer') => void
}

export interface ComposerTrigger {
  kind: 'command' | 'emoji' | 'mention' | 'room'
  find: (text: string, caret: number) => { start: number; query: string } | null
  suggest: (query: string) => readonly ComposerSuggestion[]
  label: string
  onPicked?: (
    suggestion: ComposerSuggestion,
    input: 'keyboard' | 'pointer'
  ) => void
}

export type ComposerLayout = 'new' | 'compact'

export const effectiveLayout = (
  layout: ComposerLayout,
  isPhone: boolean
): ComposerLayout => (isPhone ? 'new' : layout)
