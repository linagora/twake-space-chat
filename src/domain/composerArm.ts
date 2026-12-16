import { type ComposerStyle } from './composerStyle'

/**
 * The arm of the composer A/B test (Dxxx) of an account: Modern or Compact,
 * 50/50 over the accounts, the same every time, drawn from the user id with
 * nothing stored. FNV-1a over the code points, then one bit from the middle
 * of the hash: the lowest bit of FNV only counts the odd characters.
 *
 * Used by: PersonalizeDialog, useSettingsSnapshot.
 */
export function composerArm(userId: string): ComposerStyle {
  let hash = 0x811c9dc5
  for (const char of userId) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 16) % 2 === 0 ? 'new' : 'compact'
}
