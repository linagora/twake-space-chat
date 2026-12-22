import { makeSuperviseBot } from './superviseBot'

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
    request?: () => Promise<
      | { ok: true; accessToken: string; deviceId: string }
      | { ok: false; error: string }
    >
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
    requestSupervision: async userId => {
      steps.push(`request ${userId}`)
      return overrides.request
        ? overrides.request()
        : {
            ok: true,
            accessToken: 'syt_fresh',
            deviceId: 'SUPERVISION_FRESH123'
          }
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

describe('supervising a bot this page holds no credentials for', () => {
  const BY_ID = {
    homeserverUrl: CREDENTIALS.homeserverUrl,
    userId: CREDENTIALS.userId
  }

  it('asks the side service for a supervision device, adds that account, unlocks it, and is ready', async () => {
    const added: unknown[] = []
    const supervise = makeSuperviseBot({
      requestSupervision: () =>
        Promise.resolve({
          ok: true,
          accessToken: 'syt_fresh',
          deviceId: 'SUPERVISION_FRESH123'
        }),
      addAccount: credentials => {
        added.push(credentials)
        return Promise.resolve({ ok: true })
      },
      unlockAccount: () => Promise.resolve({ status: 'verified_from_vault' })
    })

    expect(await supervise(BY_ID)).toEqual({ ok: true })
    expect(added).toEqual([
      {
        ...BY_ID,
        accessToken: 'syt_fresh',
        deviceId: 'SUPERVISION_FRESH123'
      }
    ])
  })

  it('asks nothing of the side service when it already holds credentials', async () => {
    const { steps, supervise } = setup()

    await supervise(CREDENTIALS)

    expect(steps.some(step => step.startsWith('request'))).toBe(false)
  })

  it.each(['request_failed', 'not_found', 'rate_limited', 'signin_required'])(
    'says identity_failed (retry offered), never not_supervised_here, when the side service answers %s, and adds nothing',
    async error => {
      const { steps, supervise } = setup({
        request: () => Promise.resolve({ ok: false, error })
      })

      expect(await supervise(BY_ID)).toEqual({
        ok: false,
        error: 'identity_failed'
      })
      expect(steps).toEqual([`request ${BY_ID.userId}`])
    }
  )

  it('says identity_failed when the request itself throws', async () => {
    const { supervise } = setup({
      request: () => Promise.reject(new Error('network'))
    })

    expect(await supervise(BY_ID)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('is not ready when the bot recovery key is not in the vault', async () => {
    const { supervise } = setup({
      unlock: () => Promise.resolve({ status: 'needs_key' })
    })

    expect(await supervise(BY_ID)).toEqual({
      ok: false,
      error: 'identity_failed'
    })
  })

  it('says the limit is reached when the new account cannot be added', async () => {
    const { supervise } = setup({
      add: () => Promise.resolve({ ok: false, error: 'too_many_accounts' })
    })

    expect(await supervise(BY_ID)).toEqual({
      ok: false,
      error: 'too_many_accounts'
    })
  })
})
