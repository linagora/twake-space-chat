const ALLOW =
  'clipboard-write; microphone; camera; autoplay; display-capture; fullscreen'

function open(iframe: HTMLIFrameElement): void {
  iframe.setAttribute('allow', ALLOW)
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = '0'
}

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
