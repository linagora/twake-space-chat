/** Saves the files of messages in the Twake Drive of the user. */
export interface DriveFiles {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  /**
   * Saves in the folder Chat of Downloads of the user's Drive
   * (`io.cozy.apps/chat`), through its UPLOAD intent; Drive keeps both files
   * on a name clash and adjusts the new name. Resolves the name saved;
   * rejects when Drive cannot be reached.
   */
  saveFile: (file: {
    name: string
    mimeType: string
    data: ArrayBuffer
  }) => Promise<string>
}
