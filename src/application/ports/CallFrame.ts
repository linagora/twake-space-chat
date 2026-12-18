export type CallFrameError = 'frame_unavailable'

export interface CallFrameOptions {
  roomId: string
  server: { url: string; token: string }
  meetUrl: string
  withCamera: boolean
  withMicrophone: boolean
  displayName?: string
}

export interface CallFrameHandlers {
  onJoined: () => void
  onLeft: () => void
  onError: (code: string) => void
}

export type CallFrameResult =
  { ok: true; close: () => void } | { ok: false; error: CallFrameError }

export const CALL_FRAME_CONTAINER_WAIT_MS = 5000

export interface CallFrame {
  attach(container: HTMLElement | null): void
  open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult>
}
