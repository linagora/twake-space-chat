import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

/*
 * The automatic translation by the Scribe (2026-11-09), kept in the account
 * data `app.twake.chat.auto_translate` as `{ enabled, prompt }`: off unless
 * the user turned it on, on every device of the account.
 */

const TYPE = 'app.twake.chat.auto_translate'

/** A client whose account data is `stored`, and which writes there. */
const clientWith = (
  stored: Record<string, unknown>,
  setAccountData: jest.Mock = jest.fn((type: string, content: unknown) => {
    stored[type] = content
    return Promise.resolve({})
  })
): MatrixClient =>
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  ({
    getAccountData: (type: string) =>
      type in stored ? { getContent: () => stored[type] } : undefined,
    setAccountData
  }) as unknown as MatrixClient

const prefsWith = (
  stored: Record<string, unknown>,
  setAccountData?: jest.Mock
): MatrixAccountPrefs =>
  new MatrixAccountPrefs(clientWith(stored, setAccountData), () => undefined)

describe('the automatic translation, read', () => {
  it('is off for an account that never chose', async () => {
    expect(await prefsWith({}).fetchAutoTranslate()).toBeNull()
  })

  it('is the language chosen when on', async () => {
    const prefs = prefsWith({
      [TYPE]: { enabled: true, prompt: 'translate-english' }
    })
    expect(await prefs.fetchAutoTranslate()).toBe('translate-english')
  })

  it('is off when turned off, whatever language it kept', async () => {
    const prefs = prefsWith({
      [TYPE]: { enabled: false, prompt: 'translate-english' }
    })
    expect(await prefs.fetchAutoTranslate()).toBeNull()
  })

  it.each<[string, unknown]>([
    ['no language', { enabled: true }],
    ['a prompt that is no translation', { enabled: true, prompt: 'summarize' }],
    ['an unknown language', { enabled: true, prompt: 'translate-klingon' }],
    [
      'a switch that is no boolean',
      { enabled: 'yes', prompt: 'translate-french' }
    ],
    ['a string', 'translate-french'],
    ['nothing', null]
  ])('is off for malformed content: %s', async (_case, content) => {
    expect(await prefsWith({ [TYPE]: content }).fetchAutoTranslate()).toBeNull()
  })
})

describe('the automatic translation, saved', () => {
  it('writes the language turned on, and reads it back', async () => {
    const stored: Record<string, unknown> = {}
    const prefs = prefsWith(stored)

    expect(await prefs.saveAutoTranslate('translate-french')).toEqual({
      ok: true
    })

    expect(stored[TYPE]).toEqual({ enabled: true, prompt: 'translate-french' })
    expect(await prefs.fetchAutoTranslate()).toBe('translate-french')
  })

  it('turns it off with null, and reads it back off', async () => {
    const stored: Record<string, unknown> = {
      [TYPE]: { enabled: true, prompt: 'translate-french' }
    }
    const prefs = prefsWith(stored)

    expect(await prefs.saveAutoTranslate(null)).toEqual({ ok: true })

    expect(stored[TYPE]).toMatchObject({ enabled: false })
    expect(await prefs.fetchAutoTranslate()).toBeNull()
  })

  it('says the request failed when the server refuses the write', async () => {
    const prefs = prefsWith(
      {},
      jest.fn(() => Promise.reject(new Error('M_FORBIDDEN')))
    )

    expect(await prefs.saveAutoTranslate('translate-english')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await prefs.fetchAutoTranslate()).toBeNull()
  })
})
