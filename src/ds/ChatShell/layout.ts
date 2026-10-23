// Widths shared by the columns of the screen. The mockup draws the room list
// and the side pane equal, so they share one value: the panel is one fixed
// column beside the conversation, never the whole screen from 769 px up.

/** The room list column and the side pane (room info, profile). */
export const PANE_WIDTH = 360
/** The conversation keeps at least this much; below it the pane overlays. */
export const MIN_CONVERSATION_WIDTH = 360
/** Gaps of the panes on a large screen: two between three panes, one edge. */
export const PANE_GAPS = 24
/** The thread window, open and folded (it floats over the panes, D3). */
export const THREAD_WINDOW_WIDTH = 420
export const THREAD_WINDOW_FOLDED_WIDTH = 320
/** Keeps the send button of the composer, bottom right, out of the windows. */
export const THREAD_WINDOW_BOTTOM_OFFSET = 88
/** The conversation column beside a call. */
export const CALL_CONVERSATION_WIDTH = 380
