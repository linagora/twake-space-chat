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
