import { type ReactNode } from 'react'

/** A person, a room, a command or an emoji offered while writing. */
export interface ComposerSuggestion {
  id: string
  /** Inserted in the text. */
  label: string
  /** Shown under the label: the user id. */
  detail?: string
  avatar?: ReactNode
  /** Inserted in place of the label, without a space after (an emoji). */
  insert?: string
  /** The static test id of its row, in place of the one of its list. */
  testId?: string
  /**
   * Picked, does this instead of being written: `from`–`to` is the word
   * typed (« /quote »), to take out (a format after « / »).
   */
  run?: (from: number, to: number, input: 'keyboard' | 'pointer') => void
}

/**
 * A word the caret may be in that offers suggestions: « @person », a
 * « /command » at the start, an « :emoji ». The composer asks its triggers
 * in order; the first that finds a query wins.
 */
export interface ComposerTrigger {
  /** Names the list in tests (`mention-suggestions`) and decides the insert. */
  kind: 'command' | 'emoji' | 'mention' | 'room'
  /** The query before the caret, and where it starts; null: not in one. */
  find: (text: string, caret: number) => { start: number; query: string } | null
  suggest: (query: string) => readonly ComposerSuggestion[]
  /** Names the list of suggestions for screen readers. */
  label: string
  /** Told when one of the suggestions is chosen, and how. */
  onPicked?: (
    suggestion: ComposerSuggestion,
    input: 'keyboard' | 'pointer'
  ) => void
}

/**
 * How the composer is drawn: `new`, one row of small tools under the field
 * (the default, D675); `compact`, one row: « + » and a round Send or
 * microphone button outside a pill field that holds the tools. The account setting names the same two (`ComposerStyle` of
 * `@/domain/composerStyle`): the design system does not import the domain.
 */
export type ComposerLayout = 'new' | 'compact'

/**
 * The layout really drawn: a phone below 769 px always has the Modern
 * composer (D906), whatever the setting.
 */
export const effectiveLayout = (
  layout: ComposerLayout,
  isPhone: boolean
): ComposerLayout => (isPhone ? 'new' : layout)
