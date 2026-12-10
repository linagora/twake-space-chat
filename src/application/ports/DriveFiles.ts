/** Saves the files of messages in the Twake Drive of the user. */
export interface DriveFiles {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  /**
   * Saves in the folder Chat of Downloads of the user's Drive
   * (`io.cozy.apps/chat`), through its UPLOAD intent; Drive keeps both files
   * on a name clash and adjusts the new name. Resolves the id and the name
   * saved; rejects when Drive cannot be reached.
   */
  saveFile: (file: {
    name: string
    mimeType: string
    data: ArrayBuffer
  }) => Promise<{ id: string; name: string }>
  /**
   * Lets the user move a file of the Drive to the folder they choose, through
   * the MOVE intent of Drive (twake-drive `docs/move-intent.md`): its picker
   * shows over the page, with `confirmLabel` on its confirm button, and owns
   * the cancellation. Resolves the name and the path of the file once moved;
   * null when the user cancels; rejects when Drive cannot be reached or fails.
   */
  organizeFile: (
    fileId: string,
    confirmLabel: string
  ) => Promise<{ name: string; path: string } | null>
}
