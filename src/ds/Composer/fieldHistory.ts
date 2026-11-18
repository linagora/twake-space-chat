// The undo of the composer field. The page is written again after a paste or
// a new line, which empties the undo of the browser: the field keeps its own.

/** A text and the selection that goes with it. */
export interface Snapshot {
  text: string
  selection: [number, number]
}

const LIMIT = 200
// Typing within this time of the last key is one step of undo
const TYPING_GAP_MS = 1000

/**
 * A stack of snapshots with a cursor. `push` adds a step (a typed key joins
 * the step of the key before it), `move` goes back or forth and answers the
 * snapshot to show, or null at either end.
 */
export function createHistory(text: string): {
  push: (next: Snapshot, before?: [number, number], isTyping?: boolean) => void
  move: (delta: 1 | -1) => Snapshot | null
} {
  const stack: Snapshot[] = [{ text, selection: [text.length, text.length] }]
  let index = 0
  // The index always points inside the stack
  const current = (): Snapshot => stack.at(index) ?? { text, selection: [0, 0] }
  let typedAt = 0
  return {
    push(next, before, isTyping = false) {
      if (next.text === current().text) return
      const now = Date.now()
      // The selection the change replaced is what an undo gives back
      if (before) current().selection = before
      const joins =
        isTyping &&
        index > 0 &&
        index === stack.length - 1 &&
        now - typedAt < TYPING_GAP_MS
      if (!joins) index += 1
      stack.length = index + 1
      stack[index] = next
      typedAt = isTyping ? now : 0
      if (stack.length > LIMIT) {
        stack.shift()
        index -= 1
      }
    },
    move(delta) {
      const target = index + delta
      if (target < 0 || target >= stack.length) return null
      index = target
      typedAt = 0
      return current()
    }
  }
}

/** Which way an input type of the browser (its Undo menu) moves the history. */
export const inputDirection = (inputType: string): -1 | 0 | 1 =>
  inputType === 'historyUndo' ? -1 : inputType === 'historyRedo' ? 1 : 0

/** Which way a key moves it: ⌘Z, Ctrl+Z undo; ⇧⌘Z, Ctrl+Y redo; else 0. */
export function keyDirection(event: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}): -1 | 0 | 1 {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return 0
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 1 : -1
  return key === 'y' && event.ctrlKey ? 1 : 0
}
