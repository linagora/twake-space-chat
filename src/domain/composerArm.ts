import { type ComposerStyle } from './composerStyle'

export function composerArm(userId: string): ComposerStyle {
  let hash = 0x811c9dc5
  for (const char of userId) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 16) % 2 === 0 ? 'new' : 'compact'
}
