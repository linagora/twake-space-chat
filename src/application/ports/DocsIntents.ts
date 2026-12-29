import { type CreatedDoc, type DocsDraft } from '@/domain/docs'

export type { CreatedDoc, DocsDraft }

export interface DocsEvents {
  onReady: () => void
  onHideCross: () => void
}

export interface DocsIntents {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  create: (
    container: HTMLElement,
    draft: DocsDraft,
    events: DocsEvents
  ) => Promise<CreatedDoc | null>
  open: (
    container: HTMLElement,
    url: string,
    events: DocsEvents
  ) => Promise<void>
  stop: () => void
}
