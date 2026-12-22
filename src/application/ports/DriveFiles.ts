export interface DriveFiles {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  saveFile: (file: {
    name: string
    mimeType: string
    data: ArrayBuffer
    reference?: string
  }) => Promise<{ name: string; fileId: string | null }>
  lookupFiles: (
    eventIds: readonly string[]
  ) => Promise<ReadonlyMap<string, string>>
  openFile: (
    container: HTMLElement,
    fileId: string,
    events: { onReady: () => void }
  ) => Promise<void>
  organizeFile: (
    container: HTMLElement,
    fileId: string,
    confirmLabel: string
  ) => Promise<{ name: string; path: string } | null>
}
