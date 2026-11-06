import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type Encryption } from '@/application/ports/Encryption'
import { type Device } from '@/domain/encryption'

/** The device ids of the account this device has seen, kept on this device. */
export interface SeenDevices {
  /** Null before the first run. */
  read(): readonly string[] | null
  write(ids: readonly string[]): void
}

export type WatchNewDevices = (
  userId: string,
  seen: SeenDevices,
  onChange: (devices: readonly Device[]) => void
) => () => void

/**
 * Calls `onChange` with the devices of the account that this device has not
 * seen, now and at each change of the devices. The first run only notes what
 * exists. D14: every new sign-in cross-signs itself, so only this list tells
 * a new device from an old one. Returns the unsubscribe function.
 */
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
      // This device just signed in, or the app moved this browser to a new
      // device (D218, D282): its list starts again. The devices before it are
      // announced by the others, never on itself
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

/** « Yes » remembers the devices; « No » leaves them, to be signed out. */
export function makeAnswerNewDevices(deps: {
  analytics: Analytics
}): AnswerNewDevices {
  return (seen, devices, wasMe, input) => {
    deps.analytics.track({ name: 'new_device_answered', wasMe, input })
    if (!wasMe) return
    seen.write([...(seen.read() ?? []), ...devices.map(device => device.id)])
  }
}
