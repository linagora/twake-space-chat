// One suite of behaviours for `NotificationRules`, run against the in-memory
// fake (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// « Do not disturb » is the master push rule of the account, `.m.rule.master`
// of `global.override` (Matrix spec, push rules): on while the rule is
// enabled. Nothing else holds it, so it is the same on every device and
// follows a change made by another client (Clément, 2026-11-10).
import { type NotificationRules } from '@/application/ports/NotificationRules'

export interface NotificationRulesSubject {
  /** The port of the user under test, on this device. */
  port: NotificationRules
  /** Another client of the same account enables or disables the master rule. */
  changeElsewhere(isOn: boolean): Promise<void>
  /**
   * Polls until `read` gives a value: the server sends the new rules back
   * with the sync, the fake answers at once.
   */
  settle<T>(read: () => Promise<T | null | undefined | false>): Promise<T>
}

export function describeNotificationRulesContract(
  make: () => Promise<NotificationRulesSubject>
): void {
  let subject: NotificationRulesSubject
  let port: NotificationRules

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  /** « Do not disturb » once it reads `isOn`. */
  const settledTo = (isOn: boolean): Promise<true> =>
    subject.settle(async () => (await port.fetchDoNotDisturb()) === isOn)

  describe('« Do not disturb », the master push rule', () => {
    it('is off for an account that never turned it on', async () => {
      expect(await port.fetchDoNotDisturb()).toBe(false)
    })

    it('turned on, reads on; turned off again, reads off', async () => {
      expect(await port.saveDoNotDisturb(true)).toEqual({ ok: true })
      await settledTo(true)

      expect(await port.saveDoNotDisturb(false)).toEqual({ ok: true })
      await settledTo(false)
    })

    it('reads on when another client of the account enabled the rule', async () => {
      await subject.changeElsewhere(true)

      await settledTo(true)
    })

    it('tells a subscriber the change made by another client, then stops once unsubscribed', async () => {
      const heard: boolean[] = []
      const stop = port.subscribeDoNotDisturb(isOn => heard.push(isOn))

      await subject.changeElsewhere(true)
      await subject.settle(() => Promise.resolve(heard.includes(true)))
      stop()
      await subject.changeElsewhere(false)
      await settledTo(false)

      expect(heard.at(-1)).toBe(true)
      expect(heard).not.toContain(false)
    })

    it('tells a subscriber the change saved on this device', async () => {
      const heard: boolean[] = []
      const stop = port.subscribeDoNotDisturb(isOn => heard.push(isOn))

      await port.saveDoNotDisturb(true)
      await subject.settle(() => Promise.resolve(heard.at(-1) === true))
      stop()
    })

    it('leaves the notification settings of the account as they were', async () => {
      const before = await port.fetchNotificationSettings()

      await port.saveDoNotDisturb(true)
      await settledTo(true)

      expect(await port.fetchNotificationSettings()).toEqual(before)
    })
  })
}
