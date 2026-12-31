import { type KeptTeamsPusher } from '@/application/ports/TeamsPairing'
import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'
import { isRecord, readText } from '@/domain/json'
import { type TeamsPusherKey } from '@/domain/teamsPusher'

export class StorageTeamsPusher implements KeptTeamsPusher {
  readonly #key: string

  constructor(accountKey: string) {
    this.#key = STORAGE_KEYS.teamsPusher + accountKey
  }

  read(): TeamsPusherKey | null {
    try {
      const kept: unknown = JSON.parse(
        localStorage.getItem(this.#key) ?? 'null'
      )
      if (!isRecord(kept)) return null
      const appId = readText(kept, 'appId')
      const pushkey = readText(kept, 'pushkey')
      return appId && pushkey ? { appId, pushkey } : null
    } catch (error) {
      ignoreExpected(error, 'damaged or blocked storage reads as no pusher')
      return null
    }
  }

  write(key: TeamsPusherKey): void {
    try {
      localStorage.setItem(this.#key, JSON.stringify(key))
    } catch (error) {
      ignoreExpected(error, 'without storage the next start pairs again')
    }
  }

  clear(): void {
    localStorage.removeItem(this.#key)
  }
}
