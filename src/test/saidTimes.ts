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
