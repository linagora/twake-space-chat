import { join, relative } from 'node:path'

import {
  type OpeningTag,
  openingTags,
  productionSources,
  tagNames
} from '@/test/jsxTags'

import { staticIdOr } from './analyticsCapture'

const CONTROLS = [
  'button',
  'a',
  'input',
  'textarea',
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

function isInert({ attributes, raw }: OpeningTag): boolean {
  return (
    /(?:^|\s)type="hidden"/.test(attributes) ||
    /(?:^|\s)aria-hidden(?:\s|=(?:"true"|\{true\})|$)/.test(attributes) ||
    /['"]aria-hidden['"]\s*:\s*true/.test(raw) ||
    /pointerEvents\s*:\s*['"]none['"]/.test(raw)
  )
}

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
  if (/(?:^|\s)\{\.\.\.\}/.test(attributes)) return null
  if (/['"]data-testid['"]\s*:/.test(raw)) return null
  return 'no test id'
}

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
