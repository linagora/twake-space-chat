export function isolatesText(
  text: string,
  root: ParentNode = document.body
): boolean {
  return Array.from(root.querySelectorAll('bdi, [dir="auto"]')).some(
    box => box.textContent === text
  )
}
