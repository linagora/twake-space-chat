import { type SharedTheme } from '@/domain/twakeServices'

/**
 * The settings the user shares across the Twake apps (the common settings),
 * as ToM serves them. Absent without ToM or without common settings.
 */
export interface UserSettings {
  /**
   * Null when the user has chosen no theme. Throws when ToM does not answer:
   * then nothing is known, and the theme in place stays.
   */
  fetchTheme(): Promise<SharedTheme | null>
}
