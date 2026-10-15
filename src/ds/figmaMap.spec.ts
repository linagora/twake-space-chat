import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// figma-map.json ties each component of src/ds/ to its component in the
// Figma libraries (docs/twake-mui-gaps.md): a new folder needs its entry
interface Entry {
  status: 'todo' | 'mapped' | 'no-figma'
  figma?: { library: string; key: string; name: string }
}

const map = JSON.parse(
  readFileSync(join(__dirname, 'figma-map.json'), 'utf8')
) as Record<string, Entry>
const folders = readdirSync(__dirname, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)

describe('the Figma map of the design system', () => {
  it('has one entry per component folder, and no other', () => {
    expect(folders.filter(name => !(name in map))).toEqual([])
    expect(Object.keys(map).filter(name => !folders.includes(name))).toEqual([])
  })

  it('gives the library, key and name of every mapped component', () => {
    const incomplete = Object.entries(map)
      .filter(
        ([, entry]) =>
          entry.status === 'mapped' &&
          !(entry.figma?.library && entry.figma.key && entry.figma.name)
      )
      .map(([name]) => name)

    expect(incomplete).toEqual([])
  })
})
