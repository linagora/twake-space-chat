import { makeSuperviseBot } from './superviseBot'

// D945: Settings › Bots hands Chat the SUPERVISION credentials of a new bot.
// Chat adds the bot as an account (D373), sets its encryption up on that
// device as a new account does (recovery key reserved in ToM, then saved),
// and only then says « identity ready »: Settings may then ask for the
// AGENT token. A bot whose identity is not ready must never be reported ready.
const CREDENTIALS = {
  homeserverUrl: 'https://matrix.test',
  userId: '@bot.alice.hermes:test',
  deviceId: 'SUPERVISION',
  accessToken: 'syt_supervision'
}

function setup(
  overrides: {
    add?: () => Promise<{ ok: true } | { ok: false; error: string }>
    unlock?: () => Promise<{ status: string }>
  } = {}
): {
  steps: string[]
  supervise: ReturnType<typeof makeSuperviseBot>
} {
  const steps: string[] = []
  const supervise = makeSuperviseBot({
    addAccount: async credentials => {
      steps.push(`add ${credentials.userId} ${credentials.deviceId}`)
      return overrides.add ? overrides.add() : { ok: true }
    },
    unlockAccount: async userId => {
      steps.push(`unlock ${userId}`)
      return overrides.unlock ? overrides.unlock() : { status: 'set_up' }
    }
  })
  return { steps, supervise }
}

describe('supervising a new bot', () => {
  it('adds the account, then sets its encryption up, then says it is ready', async () => {
    const { steps, supervise } = setup()

    expect(await supervise(CREDENTIALS)).toEqual({ ok: true })
    expect(steps).toEqual([
      'add @bot.alice.hermes:test SUPERVISION',
      'unlock @bot.alice.hermes:test'
    ])
  })

  it.each(['set_up', 'verified_from_vault', 'already_verified'])(
    'is ready once the identity is %s',
    async status => {
      const { supervise } = setup({ unlock: () => Promise.resolve({ status }) })

      expect(await supervise(CREDENTIALS)).toEqual({ ok: true })
    }
  )

  it('is not ready when the recovery key was set up but not saved: identity_failed, so no AGENT token and a Retry', async () => {
    const { supervise } = setup({
      unlock: () => Promise.resolve({ status: 'set_up_not_saved' })
    })

    expect(await supervise(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('says the limit is reached, as the other ways to add an account do, and sets nothing up', async () => {
    const { steps, supervise } = setup({
      add: () => Promise.resolve({ ok: false, error: 'too_many_accounts' })
    })

    expect(await supervise(CREDENTIALS)).toEqual({
      ok: false,
      error: 'too_many_accounts'
    })
    expect(steps).toHaveLength(1)
  })

  it.each(['keys_store_unavailable', 'start_failed', 'timeout'])(
    'says identity_failed, not too_many_accounts, when the account could not be added (%s)',
    async error => {
      const { supervise } = setup({
        add: () => Promise.resolve({ ok: false, error })
      })

      expect(await supervise(CREDENTIALS)).toEqual({
        ok: false,
        error: 'identity_failed'
      })
    }
  )

  it('is idempotent: a bot already added goes on to set its encryption up, then is ready', async () => {
    const { steps, supervise } = setup({
      add: () => Promise.resolve({ ok: false, error: 'account_already_added' })
    })

    expect(await supervise(CREDENTIALS)).toEqual({ ok: true })
    expect(steps).toEqual([
      'add @bot.alice.hermes:test SUPERVISION',
      'unlock @bot.alice.hermes:test'
    ])
  })

  it('is not ready for a bot already added whose identity fails', async () => {
    const { supervise } = setup({
      add: () => Promise.resolve({ ok: false, error: 'account_already_added' }),
      unlock: () => Promise.resolve({ status: 'needs_key' })
    })

    expect(await supervise(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('is not ready while the recovery key is not known: no AGENT token may be asked', async () => {
    const { supervise } = setup({
      unlock: () => Promise.resolve({ status: 'needs_key' })
    })

    expect(await supervise(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('is not ready when setting the encryption up throws', async () => {
    const { supervise } = setup({
      unlock: () => Promise.reject(new Error('tom down'))
    })

    expect(await supervise(CREDENTIALS)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('does not say ready before the encryption is set up', async () => {
    let finishUnlock: (outcome: { status: string }) => void = () => undefined
    const { supervise } = setup({
      unlock: () =>
        new Promise(resolve => {
          finishUnlock = resolve
        })
    })
    const answered = jest.fn()
    void supervise(CREDENTIALS).then(answered)
    await new Promise(resolve => setTimeout(resolve))

    expect(answered).not.toHaveBeenCalled()
    finishUnlock({ status: 'set_up' })
    await new Promise(resolve => setTimeout(resolve))
    expect(answered).toHaveBeenCalledWith({ ok: true })
  })
})
