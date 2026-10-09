/** What the picker of Twake Drive shows (D36). */
export interface DrivePickOptions {
  /** The label of Drive's button that attaches: « Attach ». */
  attachLabel: string
  theme: 'light' | 'dark'
  /** Files over it cannot be picked (the upload limit of the homeserver). */
  maxFileSize: number
  /** The picker is ready to use: it shows its own close button. */
  onReady: () => void
  /** The picker asks for the close button of the dialog, or gives it up. */
  onCloseButton: (isShown: boolean) => void
}

/**
 * The file picker of Twake Drive: the user browses their Drive and picks
 * files, which come back downloaded, to be sent as attachments.
 */
export interface DrivePicker {
  /** Signed in to the Twake SSO in this page: Drive takes its token. */
  isSignedIn: () => boolean
  /** Sends the user to the Twake SSO; they come back to this page. */
  signIn: () => Promise<void>
  /**
   * Shows the picker in `container`. The files picked, null when the user
   * cancels. Rejects when Drive cannot be reached or gives no file.
   */
  pick: (
    container: HTMLElement,
    options: DrivePickOptions
  ) => Promise<readonly File[] | null>
  /** Closes the picker shown, if any (its promise never settles then). */
  stop: () => void
}
