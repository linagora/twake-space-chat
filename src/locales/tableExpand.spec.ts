// The button of the window of a table and its title exist in every language
import de from './de.json'
import en from './en.json'
import es from './es.json'
import fr from './fr.json'
import it_ from './it.json'
import ru from './ru.json'
import vi from './vi.json'

const files = { de, en, es, fr, it: it_, ru, vi } as const

describe.each(Object.entries(files))('locale %s', (_lang, file) => {
  it.each(['expandTable', 'tableTitle'])('has chat.%s, worded', key => {
    const chat = file.chat as Record<string, unknown>
    expect(typeof chat[key]).toBe('string')
    expect((chat[key] as string).trim()).not.toBe('')
  })
})
