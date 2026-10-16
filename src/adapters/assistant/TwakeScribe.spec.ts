/** @jest-environment jsdom */
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'

import { TwakeScribe } from './TwakeScribe'

describe('TwakeScribe', () => {
  it('refuses to rewrite before the sign-in', async () => {
    const scribe = new TwakeScribe(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => null },
        'alice'
      )
    )
    expect(scribe.isSignedIn()).toBe(false)
    await expect(
      scribe.rewrite('!r', 'correct-grammar', 'helo')
    ).rejects.toThrow('not_signed_in')
  })

  it('sends the prompt and the text to the AI of the stack of the workplace, and gives its answer', async () => {
    const calls: { url: string; body: unknown }[] = []
    const realFetch = global.fetch
    // Only what the SDK reads of a response
    global.fetch = jest.fn((input: string | URL, init?: RequestInit) => {
      const url = input.toString()
      calls.push({
        url,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null
      })
      return stackAnswer(
        url.endsWith('/auth/token_exchange')
          ? TOKEN_EXCHANGE
          : { choices: [{ message: { content: ' Hello.\n' } }] }
      )
    }) as never
    try {
      const answer = await new TwakeScribe(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      ).rewrite('!r', 'correct-grammar', 'helo')
      expect(answer).toBe('Hello.')
      expect(calls[0]?.url).toBe('https://alice.twake.app/auth/token_exchange')
      const ai = calls.find(call =>
        call.url.endsWith('/ai/v1/chat/completions')
      )
      expect(ai?.url).toBe('https://alice.twake.app/ai/v1/chat/completions')
      const { messages } = ai?.body as {
        messages: { role: string; content: string }[]
      }
      expect(messages.map(m => m.role)).toEqual(['system', 'user'])
      expect(messages[0]?.content).toContain('NOT a chatbot')
      expect(messages[1]?.content).toMatch(
        /^INSTRUCTION:\nCorrect the grammar[\s\S]*\n\nTEXT:\nhelo\n$/
      )
    } finally {
      global.fetch = realFetch
    }
  })
})
