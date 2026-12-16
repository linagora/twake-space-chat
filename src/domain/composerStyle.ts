/**
 * The composer the user chose (D681): `new` (« Modern »), one row of small
 * tools under the field, the default; or `compact`, one row with « + » and
 * the round Send button outside a pill field. The composer of the design
 * system names the same two as its `layout`. The removed `classic` reads as
 * `new`.
 */
export const COMPOSER_STYLES = ['new', 'compact'] as const
export type ComposerStyle = (typeof COMPOSER_STYLES)[number]

/**
 * The style in the content of its account data: the new composer when absent
 * or malformed, the safe default.
 */
export function readComposerStyle(content: unknown): ComposerStyle {
  if (typeof content !== 'object' || content === null) return 'new'
  const { style } = content as Record<string, unknown>
  return COMPOSER_STYLES.find(name => name === style) ?? 'new'
}
