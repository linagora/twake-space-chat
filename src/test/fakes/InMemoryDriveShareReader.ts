import {
  type DriveShareReader,
  type DriveShareSummary
} from '@/application/ports/DriveShareReader'

interface ShareRef {
  stackUrl: string
  sharecode: string
}

export class InMemoryDriveShareReader implements DriveShareReader {
  readonly asked: ShareRef[] = []
  fails = false
  readonly #shares: Map<string, DriveShareSummary>

  constructor(shares: Record<string, DriveShareSummary> = {}) {
    this.#shares = new Map(Object.entries(shares))
  }

  readShare({
    stackUrl,
    sharecode
  }: ShareRef): Promise<DriveShareSummary | null> {
    this.asked.push({ stackUrl, sharecode })
    if (this.fails) return Promise.reject(new Error('Drive is down'))
    return Promise.resolve(this.#shares.get(`${stackUrl} ${sharecode}`) ?? null)
  }
}
