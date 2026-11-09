import { type Presence, type PresenceState } from '@/application/ports/Presence'
import { type StatusPreset } from '@/domain/text'

/** A presence that reads the statuses it is given and keeps what is saved. */
export class InMemoryPresence implements Presence {
  readonly statuses = new Map<string, string>()
  /** What the presence of a person says; none for the rest (hidden). */
  readonly presences = new Map<string, PresenceState>()
  readonly saved: (string | null)[] = []
  readonly presets: StatusPreset[] = []

  fetchStatus(userId: string): Promise<string | null> {
    return Promise.resolve(this.statuses.get(userId) ?? null)
  }

  fetchPresence(userId: string): Promise<PresenceState | null> {
    return Promise.resolve(this.presences.get(userId) ?? null)
  }

  subscribe(): () => void {
    return () => undefined
  }

  subscribeShown(): () => void {
    return () => undefined
  }

  subscribeFocus(): () => void {
    return () => undefined
  }

  saveStatus(text: string | null): ReturnType<Presence['saveStatus']> {
    this.saved.push(text)
    return Promise.resolve({ ok: true })
  }

  savePreset(preset: StatusPreset): ReturnType<Presence['savePreset']> {
    this.presets.push(preset)
    return Promise.resolve({ ok: true })
  }
}
