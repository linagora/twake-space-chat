const ALLOW = 'clipboard-write; microphone; camera; autoplay; display-capture'

function open(iframe: HTMLIFrameElement): void {
  iframe.setAttribute('allow', ALLOW)
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = '0'
}

/**
 * cozy-interapp hard-codes allow="clipboard-write" on the frame it adds (no
 * option), and the permission policy is read when the frame navigates: set
 * it as the frame is inserted. Returns the function that stops watching.
 */
export function watchServiceFrames(container: HTMLElement): () => void {
  container.querySelectorAll('iframe').forEach(open)
  const observer = new MutationObserver(records => {
    for (const record of records) {
      record.addedNodes.forEach(node => {
        if (node instanceof HTMLIFrameElement) open(node)
      })
    }
  })
  observer.observe(container, { childList: true })
  return () => {
    observer.disconnect()
  }
}
