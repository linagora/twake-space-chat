import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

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
  attributes: string
  raw: string
}

function withoutComments(text: string): string {
  const blank = (comment: string): string => comment.replace(/[^\n]/g, ' ')
  return text
    .replace(/(?<=^|[\s{])\/\*[\s\S]*?\*\//g, blank)
    .replace(/(?<=^|\s)\/\/[^\n]*/g, blank)
}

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
