import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'

import {
  makeCreateBot,
  makeIssueAgentToken,
  makeListBots,
  makeRemoveBot,
  makeRenameBot,
  makeSuspendBot
} from './botAccounts'

// D946: the bot accounts of the user. Every action is an event, never with a
// name, an id or a token in it.
const HERMES = { userId: '@bot.alice.hermes:localhost', name: 'Hermes' }

function setup(bots = [HERMES]): {
  port: InMemoryBotAccounts
  analytics: InMemoryAnalytics
  deps: { botAccounts: InMemoryBotAccounts; analytics: InMemoryAnalytics }
} {
  const port = new InMemoryBotAccounts({ bots })
  const analytics = new InMemoryAnalytics()
  return { port, analytics, deps: { botAccounts: port, analytics } }
}

describe('listing the bots', () => {
  it('gives the bots of the owner, and tracks nothing', async () => {
    const { deps, analytics } = setup()

    expect(await makeListBots(deps)()).toEqual({ ok: true, bots: [HERMES] })
    expect(analytics.events).toEqual([])
  })

  it('says why it cannot list', async () => {
    const port = new InMemoryBotAccounts({ isSupported: false })
    const list = makeListBots({
      botAccounts: port,
      analytics: new InMemoryAnalytics()
    })

    expect(await list()).toEqual({ ok: false, error: 'unsupported' })
  })
})

describe('creating a bot', () => {
  it('creates it, hands back its supervision credentials and tracks bot_created', async () => {
    const { deps, analytics, port } = setup([])

    const created = await makeCreateBot(deps)({ name: 'Hermes' }, 'pointer')

    expect(created).toMatchObject({
      ok: true,
      userId: '@bot.alice.hermes:localhost',
      supervision: { deviceId: 'SUPERVISION' }
    })
    expect(await port.fetchBots()).toMatchObject({ bots: [{ name: 'Hermes' }] })
    expect(analytics.events).toEqual([
      { name: 'bot_created', input: 'pointer' }
    ])
  })

  it('sends the name without the spaces around it', async () => {
    const { deps, port } = setup([])

    await makeCreateBot(deps)({ name: '  Hermes  ' }, 'keyboard')

    expect(await port.fetchBots()).toMatchObject({ bots: [{ name: 'Hermes' }] })
  })

  it.each([
    ['an empty name', { name: '  ' }],
    ['a name of 49 characters', { name: 'x'.repeat(49) }]
  ])('refuses %s without asking the server', async (_label, input) => {
    const { deps, analytics, port } = setup([])
    const spy = jest.spyOn(port, 'createBot')

    expect(await makeCreateBot(deps)(input, 'pointer')).toEqual({
      ok: false,
      error: 'invalid'
    })
    expect(spy).not.toHaveBeenCalled()
    expect(analytics.events).toEqual([
      { name: 'bot_failed', action: 'create', errorCode: 'invalid' }
    ])
  })

  it('tracks bot_failed with the reason when the server refuses (quota, slug taken)', async () => {
    const port = new InMemoryBotAccounts({ bots: [HERMES], quota: 1 })
    const analytics = new InMemoryAnalytics()
    const create = makeCreateBot({ botAccounts: port, analytics })

    expect(await create({ name: 'Other' }, 'pointer')).toEqual({
      ok: false,
      error: 'quota_reached'
    })
    expect(analytics.events).toEqual([
      { name: 'bot_failed', action: 'create', errorCode: 'quota_reached' }
    ])
  })

  // 2026-12-17: the owner never types the identifier; it comes from the name
  it('derives the identifier from the name', async () => {
    const { deps } = setup([])

    expect(
      await makeCreateBot(deps)({ name: 'Éloïse Agent' }, 'pointer')
    ).toMatchObject({ ok: true, userId: '@bot.alice.eloise-agent:localhost' })
  })

  it('gives a name with no letter nor digit the identifier « bot »', async () => {
    const { deps } = setup([])

    expect(
      await makeCreateBot(deps)({ name: '日本語' }, 'pointer')
    ).toMatchObject({ ok: true, userId: '@bot.alice.bot:localhost' })
  })

  it('takes -2 when the identifier is taken, then -3', async () => {
    const taken = ['hermes', 'hermes-2'].map(slug => ({
      userId: `@bot.alice.${slug}:localhost`,
      name: slug
    }))
    const { deps, analytics } = setup(taken)

    expect(
      await makeCreateBot(deps)({ name: 'Hermes' }, 'pointer')
    ).toMatchObject({ ok: true, userId: '@bot.alice.hermes-3:localhost' })
    // One success, no failure for the tries on the way
    expect(analytics.events).toEqual([
      { name: 'bot_created', input: 'pointer' }
    ])
  })

  it('keeps the suffixed identifier within 32 characters', async () => {
    const long = 'a'.repeat(32)
    const { deps } = setup([
      { userId: `@bot.alice.${long}:localhost`, name: 'Long' }
    ])

    const created = await makeCreateBot(deps)({ name: long }, 'pointer')

    if (!created.ok) throw new Error('not created')
    const slug = /^@bot\.alice\.(.+):localhost$/.exec(created.userId)?.[1] ?? ''
    expect(slug.length).toBeLessThanOrEqual(32)
    expect(slug.endsWith('-2')).toBe(true)
  })

  it('gives up with slug_taken after a few tries, and tracks one failure', async () => {
    const taken = [
      'hermes',
      ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `hermes-${String(n)}`)
    ]
    const port = new InMemoryBotAccounts({
      bots: taken.map(slug => ({
        userId: `@bot.alice.${slug}:localhost`,
        name: slug
      })),
      quota: 50
    })
    const analytics = new InMemoryAnalytics()
    const spy = jest.spyOn(port, 'createBot')

    expect(
      await makeCreateBot({ botAccounts: port, analytics })(
        { name: 'Hermes' },
        'pointer'
      )
    ).toEqual({ ok: false, error: 'slug_taken' })
    expect(spy.mock.calls.length).toBeGreaterThan(1)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(10)
    expect(analytics.events).toEqual([
      { name: 'bot_failed', action: 'create', errorCode: 'slug_taken' }
    ])
  })

  it('does not try again on an error that is not a slug taken', async () => {
    const { deps, port } = setup([])
    const spy = jest.spyOn(port, 'createBot')
    port.failNext('rate_limited')

    expect(await makeCreateBot(deps)({ name: 'Hermes' }, 'pointer')).toEqual({
      ok: false,
      error: 'rate_limited'
    })
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('renaming a bot', () => {
  it('renames it and tracks bot_renamed', async () => {
    const { deps, analytics, port } = setup()

    expect(
      await makeRenameBot(deps)(HERMES.userId, ' Hermes 2 ', 'pointer')
    ).toEqual({
      ok: true
    })
    expect(await port.fetchBots()).toMatchObject({
      bots: [{ name: 'Hermes 2' }]
    })
    expect(analytics.events).toEqual([
      { name: 'bot_renamed', input: 'pointer' }
    ])
  })

  it('refuses an empty name or one past 48 characters', async () => {
    const { deps, analytics } = setup()
    const rename = makeRenameBot(deps)

    expect(await rename(HERMES.userId, '', 'pointer')).toEqual({
      ok: false,
      error: 'invalid'
    })
    expect(await rename(HERMES.userId, 'x'.repeat(49), 'pointer')).toEqual({
      ok: false,
      error: 'invalid'
    })
    expect(analytics.events.map(event => event.name)).toEqual([
      'bot_failed',
      'bot_failed'
    ])
  })

  it('tracks bot_failed for a bot that is not there', async () => {
    const { deps, analytics } = setup([])

    await makeRenameBot(deps)('@bot.alice.gone:localhost', 'New', 'pointer')

    expect(analytics.events).toEqual([
      { name: 'bot_failed', action: 'rename', errorCode: 'not_found' }
    ])
  })
})

describe('giving the agent its token', () => {
  it('gives the token of the device AGENT and tracks bot_agent_token_issued, without the token', async () => {
    const { deps, analytics } = setup()

    const issued = await makeIssueAgentToken(deps)(HERMES.userId, 'pointer')

    expect(issued).toMatchObject({ ok: true, deviceId: 'AGENT' })
    expect(analytics.events).toEqual([
      { name: 'bot_agent_token_issued', input: 'pointer' }
    ])
    const accessToken = issued.ok ? issued.accessToken : ''
    expect(accessToken).not.toBe('')
    expect(JSON.stringify(analytics.events)).not.toContain(accessToken)
  })

  it('tracks bot_failed when the server rate limits', async () => {
    const { deps, analytics, port } = setup()
    port.failNext('rate_limited')

    expect(await makeIssueAgentToken(deps)(HERMES.userId, 'pointer')).toEqual({
      ok: false,
      error: 'rate_limited'
    })
    expect(analytics.events).toEqual([
      { name: 'bot_failed', action: 'issue_token', errorCode: 'rate_limited' }
    ])
  })
})

describe('a token asked before the encryption of the bot is ready', () => {
  it('says so and tracks bot_failed with the reason', async () => {
    const { deps, analytics, port } = setup()
    port.failNext('identity_not_ready')

    expect(await makeIssueAgentToken(deps)(HERMES.userId, 'pointer')).toEqual({
      ok: false,
      error: 'identity_not_ready'
    })
    expect(analytics.events).toEqual([
      {
        name: 'bot_failed',
        action: 'issue_token',
        errorCode: 'identity_not_ready'
      }
    ])
  })

  it('lists a bot the side service suspended with its reason', async () => {
    const { deps, port } = setup()
    port.suspendBecause(HERMES.userId, 'backup_changed')

    expect(await makeListBots(deps)()).toEqual({
      ok: true,
      bots: [
        { ...HERMES, status: 'suspended', suspendedReason: 'backup_changed' }
      ]
    })
  })
})

describe('suspending and removing a bot', () => {
  it('suspends the agent and tracks bot_suspended', async () => {
    const { deps, analytics } = setup()

    expect(await makeSuspendBot(deps)(HERMES.userId, 'pointer')).toEqual({
      ok: true
    })
    expect(analytics.events).toEqual([
      { name: 'bot_suspended', input: 'pointer' }
    ])
  })

  it('removes the bot and tracks bot_removed', async () => {
    const { deps, analytics, port } = setup()

    expect(await makeRemoveBot(deps)(HERMES.userId, 'pointer')).toEqual({
      ok: true
    })
    expect(await port.fetchBots()).toEqual({ ok: true, bots: [] })
    expect(analytics.events).toEqual([
      { name: 'bot_removed', input: 'pointer' }
    ])
  })

  it.each([
    ['suspend', makeSuspendBot],
    ['remove', makeRemoveBot]
  ] as const)('tracks bot_failed when %s fails', async (action, make) => {
    const { deps, analytics, port } = setup()
    port.failNext('request_failed')

    expect(await make(deps)(HERMES.userId, 'pointer')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(analytics.events).toEqual([
      { name: 'bot_failed', action, errorCode: 'request_failed' }
    ])
  })
})
