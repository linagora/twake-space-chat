import { join, relative } from 'node:path'

import {
  type OpeningTag,
  openingTags,
  productionSources,
  tagNames
} from '@/test/jsxTags'

import { staticIdOr } from './analyticsCapture'

/*
 * Need of 2026-11-09 (Clément): « every button is tracked ». A click is told
 * by the static `data-testid` of its control (D404), read on the control or
 * the nearest element above it: a control without its own id reports the id
 * of a parent, a wrong name nobody can tell from the right one. The rendered
 * `*.controlIds.spec.tsx` only see the screens they open; this guard reads
 * every control of the sources, the screens yet to come too.
 *
 * A control passes when its tag carries a `data-testid` (a static literal, or
 * an expression its caller or an enum fills), in its slots
 * (`slotProps={{ htmlInput: { 'data-testid': … } }}`), or forwards the props
 * it is given (`{...props}`: a component of `ds/`, whose callers are read
 * here too when it is one of CONTROLS).
 */

/** What the user clicks or types in, as written in the sources. */
const CONTROLS = [
  // HTML
  'button',
  'a',
  'input',
  'textarea',
  // twake-mui
  'Button',
  'IconButton',
  'ButtonBase',
  'Fab',
  'Link',
  'MenuItem',
  'ListItemButton',
  'Switch',
  'Checkbox',
  'Radio',
  'Slider',
  'Tab',
  'ToggleButton',
  'Chip',
  'TextField',
  'InputBase',
  'SearchBar',
  // ds/: they pass the `data-testid` they are given on to their control
  'IconAction',
  'PillButton',
  'RoundButton',
  'MenuAction',
  'MenuButton',
  'MenuRadio',
  'ListRowButton',
  'PickRowButton',
  'SearchField',
  'ToggleRow'
]

/**
 * Whether the tag is a control: one of CONTROLS (a chip only once clickable,
 * MUI then gives it `role=button`), or any other made one by its attributes
 * (`<Box component="button">`, `<Stack role="option">`), as the roles of
 * `INTERACTIVE` in `analyticsCapture.ts`.
 */
function isControl(name: string, { attributes }: OpeningTag): boolean {
  const at = ` ${attributes} `
  if (name === 'Chip') {
    return /\s(?:onClick|onDelete|clickable(?!=\{false\}))[\s=]/.test(at)
  }
  if (CONTROLS.includes(name)) return true
  return (
    /\srole="(?:button|link|menuitem\w*|tab|option|switch|checkbox|radio|textbox|searchbox|combobox)"/.test(
      at
    ) ||
    /\scomponent="(?:button|a|summary|input|textarea)"/.test(at) ||
    /\scontentEditable[\s=]/.test(at)
  )
}

/**
 * Never clicked nor typed in: a hidden input, an element hidden from
 * assistive technologies (as `src/test/controlIds.ts` skips them), or the
 * picture of a state the row around it holds (its input hidden, or the
 * pointer going through it: the click is the row's, told by the row's id).
 */
function isInert({ attributes, raw }: OpeningTag): boolean {
  return (
    /(?:^|\s)type="hidden"/.test(attributes) ||
    /(?:^|\s)aria-hidden(?:\s|=(?:"true"|\{true\})|$)/.test(attributes) ||
    /['"]aria-hidden['"]\s*:\s*true/.test(raw) ||
    /pointerEvents\s*:\s*['"]none['"]/.test(raw)
  )
}

/** Why the tag reports no id of its own, or null when it does. */
function problemOf({ attributes, raw }: OpeningTag): string | null {
  const id = /(?:^|\s)data-testid=(?:"([^"]*)"|'([^']*)'|(\{\}))/.exec(
    attributes
  )
  if (id) {
    const literal = id[1] ?? id[2]
    return literal !== undefined && staticIdOr(literal) === 'unknown'
      ? `not static "${literal}"`
      : null
  }
  // Given on, by its caller: `{...props}` at the top level
  if (/(?:^|\s)\{\.\.\.\}/.test(attributes)) return null
  // In a slot: the input of a field, of a switch
  if (/['"]data-testid['"]\s*:/.test(raw)) return null
  return 'no test id'
}

/**
 * `file:line <Name>: problem` of each control of the sources whose click
 * would not be told by an id of its own: the worklist of the failure.
 */
function controlsWithoutOwnId(): string[] {
  const SRC = join(__dirname, '..')
  return productionSources(SRC)
    .flatMap(file =>
      tagNames(file).flatMap(name =>
        openingTags(file, name)
          .filter(tag => isControl(name, tag) && !isInert(tag))
          .flatMap(tag => {
            const problem = problemOf(tag)
            return problem
              ? [
                  `${relative(SRC, file)}:${String(tag.line)} <${name}>: ${problem}`
                ]
              : []
          })
      )
    )
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
}

describe('every control of the sources has its own test id', () => {
  it('every button, link, menu item, choice and field carries or forwards a static data-testid', () => {
    expect(controlsWithoutOwnId()).toEqual([])
  })

  it('reads the controls of the sources (what the case above relies on)', () => {
    const SRC = join(__dirname, '..')
    const read = productionSources(SRC).flatMap(file =>
      CONTROLS.flatMap(name => openingTags(file, name))
    )

    expect(read.length).toBeGreaterThan(300)
  })
})
