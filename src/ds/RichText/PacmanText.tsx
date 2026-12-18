import { Fragment, type ReactElement } from 'react'

import { PACMAN_SRC, PACMAN_STYLE, splitPacman } from './pacman'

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
