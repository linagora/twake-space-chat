/**
 * How many times a text reaches a screen reader inside `root`: the deepest
 * elements holding exactly that text, out of any `aria-hidden` or `hidden`
 * subtree. A badge drawn once and said once counts 1, whether its visible
 * copy is hidden from readers behind a visually hidden one or not.
 */
export function saidTimes(root: HTMLElement, text: string): number {
  const holders = Array.from(root.querySelectorAll<HTMLElement>('*')).filter(
    element =>
      element.textContent.trim() === text &&
      !Array.from(element.children).some(
        child => child.textContent.trim() === text
      )
  )
  return holders.filter(
    element => element.closest('[aria-hidden="true"], [hidden]') === null
  ).length
}
