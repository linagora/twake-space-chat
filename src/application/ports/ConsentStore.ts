/**
 * The analytics choice of the user, kept with their account settings, where
 * the server reads it too (twake-react-app §12).
 */
export interface ConsentStore {
  /** Null when the user was never asked (or the settings are not synced yet). */
  read(): Promise<boolean | null>
  write(isGranted: boolean): Promise<void>
}
