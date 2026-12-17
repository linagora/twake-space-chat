import { Fragment, type ReactElement } from 'react'

import { PACMAN_SRC, PACMAN_STYLE, splitPacman } from './pacman'

/**
 * A plain text where each « :v » is drawn as the Pac-Man image, named « :v »
 * for a screen reader.
 *
 * Used by: RichText, for a message without HTML.
 */
export function PacmanText({ text }: { text: string }): ReactElement {
  return (
    <>
      {splitPacman(text).map((piece, index) => (
        <Fragment key={index}>
          {index > 0 && <img alt=":v" src={PACMAN_SRC} style={PACMAN_STYLE} />}
          {piece}
        </Fragment>
      ))}
    </>
  )
}
