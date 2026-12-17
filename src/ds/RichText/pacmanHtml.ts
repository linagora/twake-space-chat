import { PACMAN_SRC, PACMAN_STYLE, splitPacman } from './pacman'

/** The nodes of `piece`s with a Pac-Man image between each two. */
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

/**
 * The sanitised `html` with each « :v » of its text drawn as the Pac-Man
 * image. Code, pre, links and spoilers keep the text. A template parses
 * without running or loading anything; the image is added after the
 * sanitising, so it never goes through it.
 *
 * Used by: RichText, for a formatted message.
 */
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
