import { type ScribePrompt } from '@/domain/scribe'

export interface Scribe {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  host: () => string | null
  rewrite: (
    roomId: string,
    prompt: ScribePrompt,
    text: string
  ) => Promise<string>
}
