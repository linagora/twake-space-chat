import { type WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { type Scribe } from '@/application/ports/Scribe'
import { type ScribePrompt } from '@/domain/scribe'

import { scribeMessages } from './scribePrompts'

/** What the stack answers, in the format of OpenAI (cozy-stack docs/ai.md). */
interface Completion {
  choices?: { message?: { content?: string | null } }[]
}

/**
 * The scribe of Twake Assistant: the prompts of linagora/ai-prompts sent to
 * `POST /ai/v1/chat/completions` of the stack of the workplace that serves
 * the intents of Drive (D36, D53). The stack takes the ID token of the
 * Twake SSO in exchange for its own token.
 */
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

  // The room gates the call in the use case (D215); the AI sees only the text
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
