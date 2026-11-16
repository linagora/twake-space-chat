/**
 * CSS variable a container sets to bound the message field shorter than the
 * default 60% of the window (see DECISION.md, the message field cap): the floating thread window is lower than
 * the window, so 60dvh could leave its timeline no room.
 *
 * Used by: MarkdownField (reads it), FloatingWindow (sets it).
 */
export const FIELD_MAX_VAR = '--composer-field-max'
