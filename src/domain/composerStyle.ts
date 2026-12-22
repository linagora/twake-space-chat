export const COMPOSER_STYLES = ['new', 'compact'] as const
export type ComposerStyle = (typeof COMPOSER_STYLES)[number]

export function readComposerStyle(content: unknown): ComposerStyle {
  if (typeof content !== 'object' || content === null) return 'new'
  const { style } = content as Record<string, unknown>
  return COMPOSER_STYLES.find(name => name === style) ?? 'new'
}
