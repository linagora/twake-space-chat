/** Why a frame could not open (the page of Meet cannot be reached, refused). */
export type CallFrameError = 'frame_unavailable'

export interface CallFrameOptions {
  roomId: string
  /** The LiveKit server and the token of `/sfu/get`: no session of Meet. */
  server: { url: string; token: string }
  /**
   * Where the interface of Meet is: the `baseUrl` of the `app.twake.chat.meet`
   * of the well-known (D30), which may carry a path (`https://meet.example.org/api`).
   * The adapter keeps its ORIGIN alone (`new URL(meetUrl).origin`): the frame
   * is `<origin>/embed/<room>`, and that origin alone is spoken to. Only
   * `http:` and `https:` are drawn; any other scheme, or a value that is no
   * URL, is `frame_unavailable`. `http://localhost:…` is allowed (local stack).
   */
  meetUrl: string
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

/** How long `open` waits for a container before it gives up (`frame_unavailable`). */
export const CALL_FRAME_CONTAINER_WAIT_MS = 5000

/**
 * The call of a room drawn by the page of Meet in a frame (D657, D658).
 *
 * The frame is drawn in an element the screen owns (`attach`), a bare port as
 * `mailComposer`: an adapter may not import `ui/`. The frame never changes
 * parent: moving an iframe reloads it, which leaves the call.
 */
export interface CallFrame {
  /**
   * Hands the element the frame is drawn in, or `null` when the screen has
   * none any more.
   * - With no frame open it only keeps the element for the next `open`; a
   *   `open` waiting for one (`CALL_FRAME_CONTAINER_WAIT_MS`) goes on.
   * - With a frame open, another element is ignored: the frame stays where it
   *   is.
   * - `null` with a frame open removes the frame as if the user left from
   *   inside it: `onLeft` once, nothing after. After `close` it only forgets
   *   the element.
   */
  attach(container: HTMLElement | null): void
  /**
   * Draws the frame in the attached element. Without one it waits up to
   * `CALL_FRAME_CONTAINER_WAIT_MS` for `attach`, then answers
   * `frame_unavailable`.
   */
  open(
    options: CallFrameOptions,
    handlers: CallFrameHandlers
  ): Promise<CallFrameResult>
}
