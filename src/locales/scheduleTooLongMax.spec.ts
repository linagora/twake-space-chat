// Issue #1185: when the homeserver says its longest delay, the toast of a
// moment too far says it to the user (`chat.scheduleTooLongMax`, `%{max}`).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** A sentence of `chat` in a file of this folder, as written. */
const sentenceOf = (file: string, key: string): unknown => {
  const dictionary: unknown = JSON.parse(
    readFileSync(join(__dirname, file), 'utf8')
  )
  const chat = isRecord(dictionary) ? dictionary.chat : undefined
  return isRecord(chat) ? chat[key] : undefined
}
const FILES = readdirSync(__dirname).filter(file => file.endsWith('.json'))

describe('the longest delay of a scheduled message, in each language', () => {
  it.each(FILES)('has a place for the delay in its sentence in %s', file => {
    expect(sentenceOf(file, 'scheduleTooLongMax')).toEqual(
      expect.stringContaining('%{max}')
    )
  })

  // Without a limit from the server, nothing to fill in
  it.each(FILES)(
    'promises no delay in the sentence without one in %s',
    file => {
      expect(sentenceOf(file, 'scheduleTooLong')).toEqual(
        expect.stringMatching(/\S/)
      )
      expect(sentenceOf(file, 'scheduleTooLong')).not.toEqual(
        expect.stringContaining('%{')
      )
    }
  )
})
