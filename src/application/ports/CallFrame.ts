/** Why a frame could not open (the page of Meet cannot be reached, refused). */
export type CallFrameError = 'frame_unavailable'

export interface CallFrameOptions {
  roomId: string
  /** The LiveKit server and the token of `/sfu/get`: no session of Meet. */
  server: { url: string; token: string }
  withCamera: boolean
  withMicrophone: boolean
  displayName?: string
}

export interface CallFrameHandlers {
  /** The user is in the room, inside the frame. */
  onJoined: () => void
  /** The user left from inside the frame. Not called after `close`. */
  onLeft: () => void
  /** The frame failed; `code` is the one the frame gave. */
  onError: (code: string) => void
}

export type CallFrameResult =
  { ok: true; close: () => void } | { ok: false; error: CallFrameError }

/** The call of a room drawn by the page of Meet in a frame (D657, D658). */
export interface CallFrame {
  open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult>
}
