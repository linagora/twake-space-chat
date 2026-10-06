/**
 * The caret is inside a fenced code block (an odd number of ``` lines
 * before it): Enter makes a new line there instead of sending.
 */
export function isInCodeBlock(text: string, caret: number): boolean {
  return (
    text
      .slice(0, caret)
      .split('\n')
      .filter(line => line.startsWith('```')).length %
      2 ===
    1
  )
}
