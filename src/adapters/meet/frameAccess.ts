const ALLOW =
  'clipboard-write; microphone; camera; autoplay; display-capture; fullscreen'

function open(iframe: HTMLIFrameElement): void {
  iframe.setAttribute('allow', ALLOW)
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = '0'
}

/**
 * cozy-interapp hard-codes allow="clipboard-write" on the frame it adds (no
 * option), and the permission policy is read when the frame navigates, which
 * the browser starts as the frame is inserted, before any mutation observer
 * runs: so the frame is set up inside the `appendChild` that inserts it.
 * Returns the function that puts the container back as it was.
 */
export function watchServiceFrames(container: HTMLElement): () => void {
  container.querySelectorAll('iframe').forEach(open)
  const insert = container.appendChild.bind(container)
  container.appendChild = <T extends Node>(node: T): T => {
    if (node instanceof HTMLIFrameElement) open(node)
    return insert(node)
  }
  return () => {
    Reflect.deleteProperty(container, 'appendChild')
  }
}
