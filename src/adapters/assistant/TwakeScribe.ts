import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { type Scribe } from '@/application/ports/Scribe'
import { type ScribePrompt } from '@/domain/scribe'

import { scribeMessages } from './scribePrompts'

interface Completion {
  choices?: { message?: { content?: string | null } }[]
}

export class TwakeScribe implements Scribe {
  readonly #stack: WorkplaceStack

  constructor(stack: WorkplaceStack) {
    this.#stack = stack
  }

  isSignedIn(): boolean {
    return this.#stack.isSignedIn()
  }

  signIn(): Promise<void> {
    return this.#stack.signIn()
  }

  host(): string | null {
    return this.#stack.host()
  }

  async rewrite(
    _roomId: string,
    prompt: ScribePrompt,
    text: string
  ): Promise<string> {
    const sdk = await this.#stack.sdk()
    const completion = await sdk.fetchJSON<Completion>(
      '/ai/v1/chat/completions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: scribeMessages(prompt, text) })
      }
    )
    const answer = completion.choices?.[0]?.message?.content?.trim()
    if (!answer) throw new Error('no_answer')
    return answer
  }
}
