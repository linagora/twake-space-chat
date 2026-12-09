// The words of the menu of a message (Clément, 2026-12-09): « Copy link » is
// the link of the web address in the text, « Copy message link » the link to
// the message, so two items never share a label; « Download » offers
// « To Twake Drive » and « To my device ».
import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import italian from './it.json'
import ru from './ru.json'
import vi from './vi.json'

const KEYS = [
  'copyMessageLink',
  'copyWebLink',
  'downloadToDrive',
  'downloadToDevice',
  'savedToDrive',
  'saveToDriveFailed'
] as const

describe('the menu of a message, in English', () => {
  it('names the link of the text and the link to the message apart', () => {
    expect(en.chat.copyWebLink).toBe('Copy link')
    expect(en.chat.copyMessageLink).toBe('Copy message link')
    expect(en.chat.copyLink).toBe('Copy link')
  })

  it('names the two places a file goes to, and says how the save to Drive ended', () => {
    expect(en.chat.downloadToDrive).toBe('To Twake Drive')
    expect(en.chat.downloadToDevice).toBe('To my device')
    expect(en.chat.savedToDrive).toBe('Saved to Twake Drive')
    expect(en.chat.saveToDriveFailed).toBe('Could not save to Twake Drive')
  })
})

describe('the menu of a message, in French', () => {
  it('names the link of the text and the link to the message apart', () => {
    expect(fr.chat.copyWebLink).toBe('Copier le lien')
    expect(fr.chat.copyMessageLink).toBe('Copier le lien du message')
    expect(fr.chat.copyLink).toBe('Copier le lien')
  })

  it('names the two places a file goes to', () => {
    expect(fr.chat.downloadToDrive).toBe('Sur Twake Drive')
    expect(fr.chat.downloadToDevice).toBe('Sur mon appareil')
  })
})

describe.each([
  ['de', de],
  ['en', en],
  ['es', es],
  ['fr', fr],
  ['it', italian],
  ['ru', ru],
  ['vi', vi]
])('the menu of a message, in %s', (_lang, dictionary) => {
  it('has every new word, none empty', () => {
    const chat = dictionary.chat
    for (const key of KEYS) expect(chat[key]).toBeTruthy()
  })

  it('never gives two items of the menu the same label', () => {
    const chat = dictionary.chat
    expect(chat.copyMessageLink).not.toBe(chat.copyWebLink)
    expect(chat.downloadToDrive).not.toBe(chat.downloadToDevice)
  })
})
