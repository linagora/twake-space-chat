interface Snapshot {
  text: string
  selection: [number, number]
}

const LIMIT = 200
const TYPING_GAP_MS = 1000

const joinsTyping = (
  isTyping: boolean,
  index: number,
  size: number,
  elapsed: number
): boolean =>
  isTyping && index > 0 && index === size - 1 && elapsed < TYPING_GAP_MS

export function createHistory(text: string): {
  push: (next: Snapshot, before?: [number, number], isTyping?: boolean) => void
  move: (delta: 1 | -1) => Snapshot | null
  reset: (text: string) => void
} {
  const stack: Snapshot[] = [{ text, selection: [text.length, text.length] }]
  let index = 0
  const current = (): Snapshot => stack.at(index) ?? { text, selection: [0, 0] }
  let typedAt = 0
  return {
    push(next, before, isTyping = false) {
      if (next.text === current().text) return
      const now = Date.now()
      if (before) current().selection = before
      if (!joinsTyping(isTyping, index, stack.length, now - typedAt)) index += 1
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
    },
    reset(next) {
      if (next === current().text) return
      stack.length = 0
      stack.push({ text: next, selection: [next.length, next.length] })
      index = 0
      typedAt = 0
    }
  }
}

export const inputDirection = (inputType: string): -1 | 0 | 1 =>
  inputType === 'historyUndo' ? -1 : inputType === 'historyRedo' ? 1 : 0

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
