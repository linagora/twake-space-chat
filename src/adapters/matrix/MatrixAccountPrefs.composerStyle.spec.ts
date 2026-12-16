import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

/*
 * The composer of the account (2026-11-13), kept in the account data
 * `app.twake.chat.composer_style` as `{ style }`: the new composer unless
 * the user chose the compact one, on every device of the account.
 */

const TYPE = 'app.twake.chat.composer_style'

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

describe('the composer style, read', () => {
  it('is the new composer for an account that never chose', async () => {
    expect(await prefsWith({}).fetchComposerStyle()).toBe('new')
  })

  it.each<['new' | 'compact']>([['new'], ['compact']])(
    'is the style chosen: %s',
    async style => {
      expect(await prefsWith({ [TYPE]: { style } }).fetchComposerStyle()).toBe(
        style
      )
    }
  )

  it.each<[string, unknown]>([
    ['the removed classic style', { style: 'compact' }],
    ['the removed classic style', { style: 'classic' }],
    ['an unknown style', { style: 'slack' }],
    ['a style that is no string', { style: 3 }],
    ['no style', {}],
    ['a string', 'compact'],
    ['nothing', null]
  ])(
    'is the new composer for malformed content: %s',
    async (_case, content) => {
      expect(await prefsWith({ [TYPE]: content }).fetchComposerStyle()).toBe(
        'new'
      )
    }
  )
})

describe('the composer style, saved', () => {
  it('writes the style chosen, and reads it back', async () => {
    const stored: Record<string, unknown> = {}
    const prefs = prefsWith(stored)

    expect(await prefs.saveComposerStyle('compact')).toEqual({ ok: true })

    expect(stored[TYPE]).toEqual({ style: 'compact' })
    expect(await prefs.fetchComposerStyle()).toBe('compact')
  })

  it('writes the new style back over the compact one', async () => {
    const stored: Record<string, unknown> = { [TYPE]: { style: 'compact' } }
    const prefs = prefsWith(stored)

    expect(await prefs.saveComposerStyle('new')).toEqual({ ok: true })

    expect(stored[TYPE]).toEqual({ style: 'new' })
    expect(await prefs.fetchComposerStyle()).toBe('new')
  })

  it('says the request failed when the server refuses the write, and keeps the old style', async () => {
    const prefs = prefsWith(
      {},
      jest.fn(() => Promise.reject(new Error('M_FORBIDDEN')))
    )

    expect(await prefs.saveComposerStyle('compact')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await prefs.fetchComposerStyle()).toBe('new')
  })
})
