import { type Calls } from '@/application/ports/Calls'

export function trackJoins(calls: Calls, joined: Set<string>): Calls {
  return new Proxy(calls, {
    get: (target, key, receiver) => {
      if (key === 'saveJoin') {
        return async (...args: Parameters<Calls['saveJoin']>) => {
          const result = await target.saveJoin(...args)
          if (result.ok) joined.add(args[0])
          return result
        }
      }
      if (key === 'saveLeave') {
        return (roomId: string) => {
          joined.delete(roomId)
          return target.saveLeave(roomId)
        }
      }
      const value: unknown = Reflect.get(target, key, receiver)
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value
    }
  })
}
