import {
  type DriveShareReader,
  type DriveShareSummary
} from '@/application/ports/DriveShareReader'

interface ShareRef {
  stackUrl: string
  sharecode: string
}

/**
 * Twake Drive as the port shows it: the shares a test gives, by
 * `<stackUrl> <sharecode>`; any other is not there. `fails` makes every read
 * reject, as a stack down does (the port itself never does: the screen must
 * hold either way).
 */
export class InMemoryDriveShareReader implements DriveShareReader {
  /** Every read asked for, in order. */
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
