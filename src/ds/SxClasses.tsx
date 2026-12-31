import { ClassNames, css as serialise, type CSSObject } from '@emotion/react'
import { type ReactElement } from 'react'

import { useTheme, type SxProps, type Theme } from '@linagora/twake-mui'

type Sx = Extract<SxProps<Theme>, object>
type Serialised = ReturnType<typeof serialise>

const written = new WeakMap<Theme, WeakMap<object, Serialised>>()

function serialisedOf(theme: Theme, sx: Sx): Serialised {
  let ofTheme = written.get(theme)
  if (!ofTheme) {
    ofTheme = new WeakMap()
    written.set(theme, ofTheme)
  }
  let styles = ofTheme.get(sx)
  if (!styles) {
    styles = serialise(theme.unstable_sx(sx) as CSSObject)
    ofTheme.set(sx, styles)
  }
  return styles
}

export type ClassOf = (sx: Sx) => string

/**
 * The class of a constant `sx`, for what a list draws by the hundred: `sx` on
 * a `Box` turns the same object into CSS again at every element.
 */
export function SxClasses({
  children
}: {
  children: (classOf: ClassOf) => ReactElement
}): ReactElement {
  const theme = useTheme()
  return (
    <ClassNames>
      {emotion => children(sx => emotion.css(serialisedOf(theme, sx)))}
    </ClassNames>
  )
}

/** One constant `sx` per set of arguments, so that its class is written once. */
export function sxBy<Args extends (string | number | boolean)[]>(
  make: (...args: Args) => Sx
): (...args: Args) => Sx {
  const made = new Map<string, Sx>()
  return (...args) => {
    const key = args.join(' ')
    let sx = made.get(key)
    if (!sx) {
      sx = make(...args)
      made.set(key, sx)
    }
    return sx
  }
}
