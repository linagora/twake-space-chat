import { type Presence, type PresenceState } from '@/application/ports/Presence'
import { type StatusPreset } from '@/domain/text'

/** A presence that reads the statuses it is given and keeps what is saved. */
export class InMemoryPresence implements Presence {
  readonly statuses = new Map<string, string>()
  /** What the presence of a person says; none for the rest (hidden). */
  readonly presences = new Map<string, PresenceState>()
  readonly saved: (string | null)[] = []
  readonly presets: StatusPreset[] = []
  /** The preset the presence shows now, kept as the adapter keeps it. */
  preset: StatusPreset | null = null

  fetchStatus(userId: string): Promise<string | null> {
    return Promise.resolve(this.statuses.get(userId) ?? null)
  }

  fetchPresence(userId: string): Promise<PresenceState | null> {
    return Promise.resolve(this.presences.get(userId) ?? null)
  }

  subscribe(): () => void {
    return () => undefined
  }

  /** Every watch of a person: the id and its options, as asked. */
  readonly watches: [string, { priority?: boolean } | undefined][] = []

  subscribeShown(userId: string, options?: { priority?: boolean }): () => void {
    this.watches.push([userId, options])
    return () => undefined
  }

  subscribeFocus(): () => void {
    return () => undefined
  }

  saveStatus(
    text: string | null,
    preset?: StatusPreset
  ): ReturnType<Presence['saveStatus']> {
    this.saved.push(text)
    if (preset) this.preset = preset
    return Promise.resolve({ ok: true })
  }

  /** Every value of Do not disturb the presence was told. */
  readonly dndSyncs: boolean[] = []

  syncDoNotDisturb(isOn: boolean): Promise<void> {
    this.dndSyncs.push(isOn)
    return Promise.resolve()
  }

  savePreset(preset: StatusPreset): ReturnType<Presence['savePreset']> {
    this.presets.push(preset)
    this.preset = preset
    return Promise.resolve({ ok: true })
  }
}
