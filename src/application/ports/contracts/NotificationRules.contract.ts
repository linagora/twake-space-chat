import { type NotificationRules } from '@/application/ports/NotificationRules'

export interface NotificationRulesSubject {
  port: NotificationRules
  changeElsewhere(isOn: boolean): Promise<void>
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
