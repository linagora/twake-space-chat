/** A public share of Twake Drive: the stack that serves it and its sharecode. */
export interface DriveShareRef {
  stackUrl: string
  sharecode: string
}

/** What a card under a message shows of a share. */
export interface DriveShareSummary {
  name: string
  isFolder: boolean
  mime: string | null
  /** In bytes; null for a folder or when Drive does not tell. */
  size: number | null
}

/**
 * Twake Drive, read for the card of a public share under a message. The
 * reader's own browser asks the stack with the sharecode alone: no SSO, never
 * the homeserver.
 */
export interface DriveShareReader {
  /** The share, or null for any failure: unknown, expired, Drive down. */
  readShare: (ref: DriveShareRef) => Promise<DriveShareSummary | null>
}
