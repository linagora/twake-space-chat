import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/*
 * The guards that read the sources (`dialogRootIds.spec.tsx`,
 * `controlIdsInSources.spec.ts`): the screens no spec renders, and the ones
 * yet to come.
 */

/** The production `.tsx` under `dir`: neither specs, stories nor `src/test/`. */
export function productionSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return entry.name === 'test' ? [] : productionSources(path)
    }
    return /(?<!\.(spec|stories))\.tsx$/.test(entry.name) ? [path] : []
  })
}

export interface OpeningTag {
  line: number
  /**
   * Its attributes at the top level, whatever sits inside braces as `{}`, a
   * spread as `{...}`.
   */
  attributes: string
  /** Its whole text, braces included (`slotProps`, handlers). */
  raw: string
}

/** The comments of a file blanked out, its lines kept where they are. */
function withoutComments(text: string): string {
  const blank = (comment: string): string => comment.replace(/[^\n]/g, ' ')
  // After a space or a brace only: never the `/*` of `accept="image/*"` nor
  // the `//` of `https://`
  return text
    .replace(/(?<=^|[\s{])\/\*[\s\S]*?\*\//g, blank)
    .replace(/(?<=^|\s)\/\/[^\n]*/g, blank)
}

/** The names of the tags the file opens, `<Box` as `<button`. */
export function tagNames(file: string): string[] {
  const text = withoutComments(readFileSync(file, 'utf8'))
  return [
    ...new Set(
      [...text.matchAll(/(?<![\w$.])<([A-Za-z][\w.]*)(?=[\s>/])/g)].map(
        found => found[1] ?? ''
      )
    )
  ]
}

/**
 * Each opening tag `<Name …>` of the file. Not a type argument
 * (`useState<Tab>`): a JSX tag never follows a name.
 */
export function openingTags(file: string, name: string): OpeningTag[] {
  const text = withoutComments(readFileSync(file, 'utf8'))
  const tags: OpeningTag[] = []
  const start = new RegExp(`(?<![\\w$.])<${name}(?=[\\s>/])`, 'g')
  for (let found = start.exec(text); found; found = start.exec(text)) {
    let depth = 0
    let attributes = ''
    let at = found.index + found[0].length
    for (; at < text.length; at++) {
      const char = text.charAt(at)
      if (char === '{') {
        if (depth === 0) {
          attributes += /^\{\s*\.\.\./.test(text.slice(at, at + 20))
            ? '{...'
            : '{'
        }
        depth++
      } else if (char === '}') {
        depth--
        if (depth === 0) attributes += '}'
      } else if (depth === 0) {
        if (char === '>') break
        attributes += char
      }
    }
    tags.push({
      line: text.slice(0, found.index).split('\n').length,
      attributes,
      raw: text.slice(found.index, at + 1)
    })
    start.lastIndex = at
  }
  return tags
}
