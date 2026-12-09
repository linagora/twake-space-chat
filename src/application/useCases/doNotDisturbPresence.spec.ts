import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'

import { makeWatchDoNotDisturbPresence } from './doNotDisturbPresence'

// Clément, 2026-12-04: the presence follows Do not disturb, the master push
// rule (D652), wherever it is changed: here, on another device, by quiet
// hours. The use case starts at sign-in, reads the rule once, then follows it.

const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0))

function start(isOnAtStart: boolean): {
  rules: InMemoryChatRepository
  presence: InMemoryPresence
  stop: () => void
} {
  const rules = new InMemoryChatRepository({})
  rules.changeDoNotDisturbElsewhere(isOnAtStart)
  const presence = new InMemoryPresence()
  const stop = makeWatchDoNotDisturbPresence({
    notificationRules: rules,
    presence
  })()
  return { rules, presence, stop }
}

describe('watching Do not disturb for the presence', () => {
  it('tells the presence at start that Do not disturb is on, so that a reload keeps it', async () => {
    const { presence, stop } = start(true)
    await settle()

    expect(presence.dndSyncs).toEqual([true])
    stop()
  })

  it('tells the presence at start that it is off', async () => {
    const { presence, stop } = start(false)
    await settle()

    expect(presence.dndSyncs).toEqual([false])
    stop()
  })

  it('follows the rule when another client turns it on, then off', async () => {
    const { rules, presence, stop } = start(false)
    await settle()

    rules.changeDoNotDisturbElsewhere(true)
    await settle()
    rules.changeDoNotDisturbElsewhere(false)
    await settle()

    expect(presence.dndSyncs).toEqual([false, true, false])
    stop()
  })

  it('tells the presence only when the value changes', async () => {
    // A rule that repeats its value, as a sync that carries it again does
    let say: (isOn: boolean) => void = () => undefined
    const notificationRules = {
      fetchDoNotDisturb: () => Promise.resolve(true),
      subscribeDoNotDisturb: (listener: (isOn: boolean) => void) => {
        say = listener
        return () => undefined
      }
    }
    const presence = new InMemoryPresence()
    const stop = makeWatchDoNotDisturbPresence({
      notificationRules: notificationRules,
      presence
    })()
    await settle()

    say(true)
    say(true)
    await settle()
    say(false)
    say(false)
    await settle()

    expect(presence.dndSyncs).toEqual([true, false])
    stop()
  })

  it('stops following once stopped', async () => {
    const { rules, presence, stop } = start(false)
    await settle()
    stop()

    rules.changeDoNotDisturbElsewhere(true)
    await settle()

    expect(presence.dndSyncs).toEqual([false])
  })

  it('tells nothing when stopped before the first read comes back', async () => {
    let answer: (isOn: boolean) => void = () => undefined
    const notificationRules = {
      fetchDoNotDisturb: () =>
        new Promise<boolean>(resolve => {
          answer = resolve
        }),
      subscribeDoNotDisturb: () => () => undefined
    }
    const presence = new InMemoryPresence()
    const stop = makeWatchDoNotDisturbPresence({
      notificationRules: notificationRules,
      presence
    })()

    stop()
    answer(true)
    await settle()

    expect(presence.dndSyncs).toEqual([])
  })
})
