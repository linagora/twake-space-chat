export interface DriveShareRef {
  stackUrl: string
  sharecode: string
}

export interface DriveShareSummary {
  name: string
  isFolder: boolean
  mime: string | null
  size: number | null
}

export interface DriveShareReader {
  readShare: (ref: DriveShareRef) => Promise<DriveShareSummary | null>
}
