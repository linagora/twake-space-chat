import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type Encryption } from '@/application/ports/Encryption'
import { type Device } from '@/domain/encryption'

export interface SeenDevices {
  read(): readonly string[] | null
  write(ids: readonly string[]): void
}

export type WatchNewDevices = (
  userId: string,
  seen: SeenDevices,
  onChange: (devices: readonly Device[]) => void
) => () => void

export function makeWatchNewDevices(deps: {
  encryption: Pick<Encryption, 'fetchDevices' | 'subscribeIdentityChange'>
}): WatchNewDevices {
  const { encryption } = deps
  return (userId, seen, onChange) => {
    const check = async (): Promise<void> => {
      const devices = await encryption.fetchDevices()
      const known = seen.read()
      const all = devices.map(device => device.id)
      if (known === null) {
        seen.write(all)
        return
      }
      if (
        devices.some(device => device.isCurrent && !known.includes(device.id))
      ) {
        seen.write(all)
        onChange([])
        return
      }
      onChange(devices.filter(device => !known.includes(device.id)))
    }
    const run = (): void => {
      check().catch(() => undefined)
    }
    run()
    return encryption.subscribeIdentityChange(userId, run)
  }
}

export type AnswerNewDevices = (
  seen: SeenDevices,
  devices: readonly Device[],
  wasMe: boolean,
  input: InputMethod
) => void

export function makeAnswerNewDevices(deps: {
  analytics: Analytics
}): AnswerNewDevices {
  return (seen, devices, wasMe, input) => {
    deps.analytics.track({ name: 'new_device_answered', wasMe, input })
    if (!wasMe) return
    seen.write([...(seen.read() ?? []), ...devices.map(device => device.id)])
  }
}
