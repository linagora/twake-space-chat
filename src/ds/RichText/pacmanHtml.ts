import { PACMAN_SRC, PACMAN_STYLE, splitPacman } from './pacman'

function pacmanNodes(pieces: string[]): Node[] {
  return pieces.flatMap((piece, index) => {
    const words = document.createTextNode(piece)
    if (index === 0) return [words]
    const image = document.createElement('img')
    image.alt = ':v'
    image.src = PACMAN_SRC
    Object.assign(image.style, PACMAN_STYLE)
    return [image, words]
  })
}

export function pacmanHtml(html: string): string {
  if (!/:v/i.test(html)) return html
  const template = document.createElement('template')
  template.innerHTML = html
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT
  )
  const texts: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest('code, pre, a, [data-mx-spoiler]'))
      texts.push(n as Text)
  }
  for (const node of texts) {
    const pieces = splitPacman(node.data)
    if (pieces.length > 1) node.replaceWith(...pacmanNodes(pieces))
  }
  return template.innerHTML
}
