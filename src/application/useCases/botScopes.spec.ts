import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { makeFetchBotScopes, makeSaveBotScope } from './botScopes'

const HERMES = '@bot.alice.hermes:localhost'
const ATLAS = '@bot.alice.atlas:localhost'

function setup(scopes = {}): {
  accountPrefs: InMemoryChatRepository
  fetchScopes: ReturnType<typeof makeFetchBotScopes>
  saveScope: ReturnType<typeof makeSaveBotScope>
} {
  const accountPrefs = new InMemoryChatRepository({})
  accountPrefs.botScopes = scopes
  return {
    accountPrefs,
    fetchScopes: makeFetchBotScopes({ accountPrefs }),
    saveScope: makeSaveBotScope({ accountPrefs })
  }
}

describe('the channels of the bots of the owner', () => {
  it('reads none for an owner who limited no bot', async () => {
    expect(await setup().fetchScopes()).toEqual({})
  })

  it('reads what the owner saved', async () => {
    const { fetchScopes } = setup({ [HERMES]: { rooms: ['!a:localhost'] } })

    expect(await fetchScopes()).toEqual({
      [HERMES]: { rooms: ['!a:localhost'] }
    })
  })

  it('limits a bot to the channels chosen', async () => {
    const { accountPrefs, saveScope } = setup()

    expect(await saveScope(HERMES, ['!a:localhost', '!b:localhost'])).toEqual({
      ok: true
    })

    expect(accountPrefs.botScopes).toEqual({
      [HERMES]: { rooms: ['!a:localhost', '!b:localhost'] }
    })
  })

  it('keeps the limits of the other bots', async () => {
    const { accountPrefs, saveScope } = setup({
      [ATLAS]: { rooms: ['!c:localhost'] }
    })

    await saveScope(HERMES, ['!a:localhost'])

    expect(accountPrefs.botScopes).toEqual({
      [ATLAS]: { rooms: ['!c:localhost'] },
      [HERMES]: { rooms: ['!a:localhost'] }
    })
  })

  it('replaces the earlier choice of the same bot', async () => {
    const { accountPrefs, saveScope } = setup({
      [HERMES]: { rooms: ['!a:localhost'] }
    })

    await saveScope(HERMES, ['!b:localhost'])

    expect(accountPrefs.botScopes).toEqual({
      [HERMES]: { rooms: ['!b:localhost'] }
    })
  })

  it('writes an empty list as a bot that enters nowhere, never as no limit', async () => {
    const { accountPrefs, saveScope } = setup()

    await saveScope(HERMES, [])

    expect(accountPrefs.botScopes).toEqual({ [HERMES]: { rooms: [] } })
  })

  it('lifts the limit of a bot with null, and keeps the others', async () => {
    const { accountPrefs, saveScope } = setup({
      [HERMES]: { rooms: ['!a:localhost'] },
      [ATLAS]: { rooms: ['!c:localhost'] }
    })

    await saveScope(HERMES, null)

    expect(accountPrefs.botScopes).toEqual({
      [ATLAS]: { rooms: ['!c:localhost'] }
    })
  })

  it('keeps no duplicate room', async () => {
    const { accountPrefs, saveScope } = setup()

    await saveScope(HERMES, ['!a:localhost', '!a:localhost'])

    expect(accountPrefs.botScopes).toEqual({
      [HERMES]: { rooms: ['!a:localhost'] }
    })
  })

  it('says the request failed, and writes nothing, when the account data cannot be written', async () => {
    const { accountPrefs, saveScope } = setup()
    jest
      .spyOn(accountPrefs, 'saveBotScopes')
      .mockResolvedValue({ ok: false, error: 'request_failed' })

    expect(await saveScope(HERMES, ['!a:localhost'])).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(accountPrefs.botScopes).toEqual({})
  })
})
