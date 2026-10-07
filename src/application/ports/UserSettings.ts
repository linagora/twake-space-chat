import { type SharedSettings } from '@/domain/twakeServices'

/**
 * The settings the user shares across the Twake apps (the common settings),
 * as ToM serves them. Absent without ToM or without common settings.
 */
export interface UserSettings {
  /**
   * Throws when ToM does not answer: then nothing is known, and the theme
   * and language in place stay.
   */
  fetchSettings(): Promise<SharedSettings>
}
