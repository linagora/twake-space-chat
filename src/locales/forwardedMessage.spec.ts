// Clément, 2026-11-19: a forwarded message says « Forwarded message »
// (fr « Message transféré »), in every language the app speaks.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** `chat.forwardedMessage` of a file of this folder, as written. */
const wordsOf = (file: string): unknown => {
  const dictionary: unknown = JSON.parse(
    readFileSync(join(__dirname, file), 'utf8')
  )
  const chat = isRecord(dictionary) ? dictionary.chat : undefined
  return isRecord(chat) ? chat.forwardedMessage : undefined
}
const FILES = readdirSync(__dirname).filter(file => file.endsWith('.json'))

describe('« Forwarded message » (chat.forwardedMessage) in each language', () => {
  it('reads every language of the app', () => {
    expect(FILES).toEqual(expect.arrayContaining(['en.json', 'fr.json']))
  })

  it.each(FILES)('has its words in %s', file => {
    expect(wordsOf(file)).toEqual(expect.stringMatching(/\S/))
  })

  it('is « Forwarded message » in English and « Message transféré » in French', () => {
    expect(wordsOf('en.json')).toBe('Forwarded message')
    expect(wordsOf('fr.json')).toBe('Message transféré')
  })

  // A language left in English would pass « has its words »
  it.each(FILES.filter(file => file !== 'en.json'))(
    'is translated in %s',
    file => {
      expect(wordsOf(file)).not.toBe('Forwarded message')
    }
  )
})
