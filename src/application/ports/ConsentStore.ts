/** The analytics choice of the user, kept on the device. */
export interface ConsentStore {
  /** Null when the user was never asked. */
  read(): boolean | null
  write(isGranted: boolean): void
}
