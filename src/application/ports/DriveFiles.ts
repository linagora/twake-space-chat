/** Saves the files of messages in the Twake Drive of the user. */
export interface DriveFiles {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  /**
   * Saves in the folder Chat of Downloads of the user's Drive
   * (`io.cozy.apps/chat`), through its UPLOAD intent; Drive keeps both files
   * on a name clash and adjusts the new name. `reference` is the event id of
   * the message: Drive keeps it with the file, for `lookupFiles`. Resolves
   * the name saved and the id of the file (null when Drive gives none);
   * rejects when Drive cannot be reached.
   */
  saveFile: (file: {
    name: string
    mimeType: string
    data: ArrayBuffer
    reference?: string
  }) => Promise<{ name: string; fileId: string | null }>
  /**
   * The Drive files saved with these event ids as reference (LOOKUP intent):
   * an id Drive does not know, or whose file is in the trash, is left out.
   * Rejects when Drive cannot answer.
   */
  lookupFiles: (
    eventIds: readonly string[]
  ) => Promise<ReadonlyMap<string, string>>
  /**
   * Shows the file in the viewer of Drive (OPEN intent) inside `container`;
   * `onReady` when it shows. Resolves when the viewer is closed; rejects when
   * Drive cannot show the file.
   */
  openFile: (
    container: HTMLElement,
    fileId: string,
    events: { onReady: () => void }
  ) => Promise<void>
  /**
   * Lets the user move a file of the Drive to the folder they choose, through
   * the MOVE intent of Drive (twake-drive `docs/move-intent.md`): its picker
   * shows in `container`, with `confirmLabel` on its confirm button, and owns
   * the cancellation. Resolves the name and the path of the file once moved;
   * null when the user cancels; rejects when Drive cannot be reached or fails.
   */
  organizeFile: (
    container: HTMLElement,
    fileId: string,
    confirmLabel: string
  ) => Promise<{ name: string; path: string } | null>
}
