/** Saves the files of messages in the Twake Drive of the user. */
export interface DriveFiles {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  /**
   * Saves in the folder « Twake Chat » of the user's Drive, created if absent;
   * a taken name gets « name (2).ext », « (3) »… Resolves the name saved;
   * rejects when Drive cannot be reached.
   */
  saveFile: (file: {
    name: string
    mimeType: string
    data: ArrayBuffer
  }) => Promise<string>
}
