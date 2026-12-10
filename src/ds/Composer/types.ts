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
 * (the default, D675); `classic`, the formats bar above the text, the Scribe
 * at its left and a round Send or microphone button outside the field (D564,
 * D53, D181). The account setting names the same two (`ComposerStyle` of
 * `@/domain/composerStyle`): the design system does not import the domain.
 */
export type ComposerLayout = 'new' | 'classic'
