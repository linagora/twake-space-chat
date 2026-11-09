/**
 * True when `text`, written by a user (a name, a room name, a message), sits
 * in a box of its own that takes its direction from its content: `<bdi>` or
 * `dir="auto"`, around that text and nothing else. A name or a message in
 * Arabic or Hebrew then reads in its own order, and what the app puts after
 * it (« : », a time, « ! ») stays on its side.
 */
export function isolatesText(
  text: string,
  root: ParentNode = document.body
): boolean {
  return Array.from(root.querySelectorAll('bdi, [dir="auto"]')).some(
    box => box.textContent === text
  )
}
