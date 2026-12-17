// The drawing of « :v »: a Pac-Man of our own, as an image of the app (no
// custom emoji on the wire, DECISION.md D955)
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<defs><linearGradient id="f" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0" stop-color="#fffbe2"/><stop offset="1" stop-color="#c9b774"/>' +
  '</linearGradient></defs>' +
  '<path d="M9.5 20.5 L28.5 7.5 A14.5 14.5 0 1 0 25.5 27 Z" fill="url(#f)" ' +
  'stroke="#000" stroke-width="2" stroke-linejoin="miter"/>' +
  '<circle cx="11" cy="13" r="2.2"/><circle cx="19" cy="8.5" r="2.2"/></svg>'

export const PACMAN_SRC = `data:image/svg+xml,${encodeURIComponent(SVG)}`

/** Sized as an emoji, on the line of the words. */
export const PACMAN_STYLE = {
  width: '1.25em',
  height: '1.25em',
  verticalAlign: 'middle'
} as const

/**
 * `text` cut at each « :v » or « :V » that starts it or follows a space and
 * ends it or precedes a space (« abc:v » and « :vx » stay): the words
 * between the tokens, one more than there are tokens.
 *
 * Used by: PacmanText, pacmanHtml.
 */
export function splitPacman(text: string): string[] {
  return text.split(/(?<=^|\s):[vV](?=\s|$)/)
}
