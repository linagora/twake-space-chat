// The part of cozy-interapp (no types of its own) the Drive picker, the
// scribe and the composer of Twake Mail use
declare module 'cozy-interapp' {
  /** The intent being created; `start` shows its service in an iframe. */
  export type CozyIntent = Promise<unknown> & {
    start: (
      element: HTMLElement,
      options?: {
        onReady?: () => void
        onReadyToUse?: () => void
        /** Each result of a service that goes on (the scribe). */
        onResult?: (result: unknown) => void
        /** The service shows its own close button (Twake Mail). */
        onHideCross?: () => void
        onShowCross?: () => void
      }
    ) => StartedCozyIntent
  }
  /** Resolves with the document of the service, null when cancelled. */
  export type StartedCozyIntent = Promise<unknown> & {
    stop: () => void
    /** Posts data to the running service page. */
    sendData?: (data: unknown) => void
  }

  // eslint-disable-next-line no-restricted-syntax -- the shape of the package
  export default class Intents {
    constructor(options: {
      fetch: (method: string, path: string, body?: unknown) => Promise<unknown>
    })
    create(
      action: string,
      type: string,
      data?: Record<string, unknown>,
      permissions?: string[]
    ): CozyIntent
  }
}
