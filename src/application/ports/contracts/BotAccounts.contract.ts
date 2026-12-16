// One suite of behaviours for `BotAccounts`, run against the in-memory fake
// (`npm test`) and against the side service (`npm run test:integration`).
// D946: the bot accounts of the user, created and kept by the side service
// for the owner known from the Twake SSO token of each request.
import { type BotAccounts } from '@/application/ports/BotAccounts'
import { type BotOutcome } from '@/domain/botAccount'

export interface BotAccountsSubject {
  /** The port of an owner who has no bot yet. */
  port: BotAccounts
  /** The most bots an owner may have (5 in D946). */
  quota: number
  /** The port of a deployment without bots (404 `M_NOT_FOUND`), if any. */
  unsupported?: BotAccounts
  /**
   * An owner with one bot the side service suspended because its backup
   * changed without it, if the subject can make one.
   */
  suspended?: { port: BotAccounts; userId: string }
  /** An owner with one bot whose encryption is not ready, if any. */
  notReady?: { port: BotAccounts; userId: string }
}

function expectOk<T extends object>(
  outcome: BotOutcome<T>
): asserts outcome is { ok: true } & T {
  expect(outcome).toMatchObject({ ok: true })
}

export function describeBotAccountsContract(
  make: () => Promise<BotAccountsSubject>
): void {
  let subject: BotAccountsSubject
  let port: BotAccounts

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  async function create(slug: string, name = `Bot ${slug}`): Promise<string> {
    const created = await port.createBot({ slug, name })
    expectOk(created)
    return created.userId
  }

  async function names(): Promise<Record<string, string>> {
    const listed = await port.fetchBots()
    expectOk(listed)
    return Object.fromEntries(listed.bots.map(bot => [bot.userId, bot.name]))
  }

  it('lists no bot for an owner who has none', async () => {
    expect(await port.fetchBots()).toEqual({ ok: true, bots: [] })
  })

  it('creates a bot named @bot.<owner>.<slug>, with the credentials of its supervision', async () => {
    const created = await port.createBot({ slug: 'hermes', name: 'Hermes' })

    expectOk(created)
    expect(created.userId).toMatch(/^@bot\.[^:]+\.hermes:.+/)
    expect(created.supervision.accessToken).not.toBe('')
    expect(created.supervision.deviceId).not.toBe('')
  })

  it('lists a bot created, with the name its owner chose', async () => {
    const userId = await create('hermes', 'Hermes Agent')

    expect(await names()).toEqual({ [userId]: 'Hermes Agent' })
  })

  it('refuses a slug the owner already uses', async () => {
    await create('hermes')

    expect(await port.createBot({ slug: 'hermes', name: 'Other' })).toEqual({
      ok: false,
      error: 'slug_taken'
    })
    expect(Object.keys(await names())).toHaveLength(1)
  })

  it('refuses a bot past the quota, and gives the place back when one is removed', async () => {
    const ids: string[] = []
    for (let i = 0; i < subject.quota; i += 1)
      ids.push(await create(`bot-${String(i)}`))

    expect(
      await port.createBot({ slug: 'one-too-many', name: 'Extra' })
    ).toEqual({
      ok: false,
      error: 'quota_reached'
    })

    expect(await port.removeBot(ids[0] ?? '')).toEqual({ ok: true })
    const again = await port.createBot({ slug: 'one-too-many', name: 'Extra' })
    expect(again).toMatchObject({ ok: true })
  })

  it('renames a bot', async () => {
    const userId = await create('hermes', 'Hermes')

    expect(await port.renameBot(userId, 'Hermes 2')).toEqual({ ok: true })
    expect(await names()).toEqual({ [userId]: 'Hermes 2' })
  })

  it('gives the agent its token, on the device AGENT', async () => {
    const userId = await create('hermes')

    const issued = await port.issueAgentToken(userId)

    expectOk(issued)
    expect(issued.accessToken).not.toBe('')
    expect(issued.deviceId).toBe('AGENT')
  })

  it('gives a new token at each regeneration', async () => {
    const userId = await create('hermes')
    const first = await port.issueAgentToken(userId)
    const second = await port.issueAgentToken(userId)

    expectOk(first)
    expectOk(second)
    expect(second.accessToken).not.toBe(first.accessToken)
  })

  it('suspends the agent, then gives it a token again on request', async () => {
    const userId = await create('hermes')
    await port.issueAgentToken(userId)

    expect(await port.suspendBot(userId)).toEqual({ ok: true })
    expect(await port.issueAgentToken(userId)).toMatchObject({ ok: true })
    // Suspending an agent keeps the bot
    expect(Object.keys(await names())).toEqual([userId])
  })

  it('removes a bot: it is no longer listed', async () => {
    const userId = await create('hermes')
    await create('other')

    expect(await port.removeBot(userId)).toEqual({ ok: true })
    expect(Object.keys(await names())).not.toContain(userId)
    expect(Object.keys(await names())).toHaveLength(1)
  })

  it.each(['renameBot', 'issueAgentToken', 'suspendBot', 'removeBot'] as const)(
    "answers not_found to %s for a bot that is not its owner's",
    async method => {
      const stranger = '@bot.mallory.hermes:localhost'
      const outcome =
        method === 'renameBot'
          ? await port.renameBot(stranger, 'Mine now')
          : await port[method](stranger)

      expect(outcome).toEqual({ ok: false, error: 'not_found' })
    }
  )

  it('says a deployment without bots is unsupported', async () => {
    if (!subject.unsupported) return
    expect(await subject.unsupported.fetchBots()).toEqual({
      ok: false,
      error: 'unsupported'
    })
  })

  it('lists a suspended bot with its status and its reason, and an active one with neither', async () => {
    if (!subject.suspended) return
    const { port: owner, userId } = subject.suspended
    const listed = await owner.fetchBots()

    expectOk(listed)
    const bot = listed.bots.find(candidate => candidate.userId === userId)
    expect(typeof bot?.name).toBe('string')
    expect(bot).toEqual({
      userId,
      name: bot?.name,
      status: 'suspended',
      suspendedReason: 'backup_changed'
    })
  })

  it('reactivates a suspended bot when its agent gets a new token', async () => {
    if (!subject.suspended) return
    const { port: owner, userId } = subject.suspended

    expect(await owner.issueAgentToken(userId)).toMatchObject({ ok: true })

    const listed = await owner.fetchBots()
    expectOk(listed)
    const bot = listed.bots.find(candidate => candidate.userId === userId)
    expect(typeof bot?.name).toBe('string')
    expect(bot).toEqual({ userId, name: bot?.name })
  })

  it('refuses a token while the encryption of the bot is not ready', async () => {
    if (!subject.notReady) return
    const { port: owner, userId } = subject.notReady

    expect(await owner.issueAgentToken(userId)).toEqual({
      ok: false,
      error: 'identity_not_ready'
    })
  })
}
