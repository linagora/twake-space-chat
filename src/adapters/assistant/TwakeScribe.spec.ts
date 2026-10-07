/** @jest-environment jsdom */
import { TwakeScribe } from './TwakeScribe'

const sso = {
  getIdToken: () => 'id',
  getEmail: () => 'alice@twake.app',
  getWorkplaceFqdn: () => 'alice.twake.app',
  startLogin: () => Promise.resolve()
}
const options = {
  text: 'helo',
  prompt: 'correct-grammar' as const,
  replaceLabel: 'Replace',
  theme: 'dark' as const
}

describe('TwakeScribe', () => {
  it('refuses to open before the sign-in', async () => {
    const scribe = new TwakeScribe(
      'https://{workplaceFqdn}',
      { ...sso, getIdToken: () => null },
      'alice'
    )
    expect(scribe.isSignedIn()).toBe(false)
    await expect(
      scribe.open(document.createElement('div'), options, () => undefined)
    ).rejects.toThrow('not_signed_in')
  })

  it('opens the scribe on the text, on the stack of the workplace, and hands back the answers that replace it', async () => {
    const urls: string[] = []
    const realFetch = global.fetch
    // Only what the SDK reads of a response
    global.fetch = jest.fn((input: string | URL) => {
      urls.push(input.toString())
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            access_token: 'stack',
            refresh_token: 'r',
            client_id: 'c',
            client_secret: 's'
          })
      })
    }) as never
    const intents = await import('cozy-interapp')
    let onResult: ((result: unknown) => void) | undefined
    const create = jest
      .spyOn(intents.default.prototype, 'create')
      .mockImplementation(() =>
        Object.assign(Promise.resolve(), {
          start: (
            _element: HTMLElement,
            opts?: { onResult?: (result: unknown) => void }
          ) => {
            onResult = opts?.onResult
            return Object.assign(Promise.resolve(null), {
              stop: () => undefined
            })
          }
        })
      )
    const answers: string[] = []
    try {
      await new TwakeScribe('https://{workplaceFqdn}', sso, 'alice').open(
        document.createElement('div'),
        options,
        text => answers.push(text)
      )
      expect(urls[0]).toBe('https://alice.twake.app/auth/token_exchange')
      expect(create).toHaveBeenCalledWith(
        'OPEN',
        'io.cozy.ai.chat.conversations',
        expect.objectContaining({
          content: 'helo',
          answerActions: [{ name: 'replace', label: 'Replace' }],
          theme: { type: 'dark' }
        })
      )
      onResult?.({ answerAction: 'replace', text: 'Hello', format: 'markdown' })
      onResult?.({ capability: 'other', params: {} })
      expect(answers).toEqual(['Hello'])
    } finally {
      global.fetch = realFetch
      create.mockRestore()
    }
  })
})
