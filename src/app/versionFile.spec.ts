// What a build serves at `/version.json`: its id and, when the repo has some,
// the release notes of `release-notes.json`, which the « new version » dialog
// shows in place of its generic sentence
import { versionFileContent } from './versionFile'

describe('the content of version.json', () => {
  it('carries the notes of every language beside the build id', () => {
    const notes = {
      en: '- Faster search\n- Dark mode',
      fr: '- Recherche plus rapide\n- Thème sombre'
    }

    expect(versionFileContent('build-1', notes)).toEqual({
      build: 'build-1',
      notes
    })
  })

  it('keeps the notes of the one language that has some', () => {
    expect(
      versionFileContent('build-1', { en: '- Faster search', fr: '' })
    ).toEqual({ build: 'build-1', notes: { en: '- Faster search' } })
  })

  it('drops a language whose notes are only blanks', () => {
    expect(
      versionFileContent('build-1', { en: '- Faster search', fr: ' \n\t ' })
    ).toEqual({ build: 'build-1', notes: { en: '- Faster search' } })
  })

  it('drops an entry that is not a text', () => {
    expect(
      versionFileContent('build-1', {
        en: '- Faster search',
        fr: ['- Recherche plus rapide'],
        de: 3,
        es: null,
        it: { text: '- Ricerca' }
      })
    ).toEqual({ build: 'build-1', notes: { en: '- Faster search' } })
  })

  it('is the build id alone while the notes file is empty', () => {
    expect(versionFileContent('build-1', {})).toEqual({ build: 'build-1' })
  })

  it('is the build id alone when no language has usable notes', () => {
    expect(versionFileContent('build-1', { en: '', fr: '   ', de: 3 })).toEqual(
      { build: 'build-1' }
    )
  })

  it.each([
    ['a list', ['- Faster search']],
    ['a text', '- Faster search'],
    ['a number', 3],
    ['null', null],
    ['nothing', undefined]
  ])('is the build id alone when the notes file holds %s', (_what, notes) => {
    expect(versionFileContent('build-1', notes)).toEqual({ build: 'build-1' })
  })

  it('has no notes key at all without notes, once written as JSON', () => {
    expect(JSON.stringify(versionFileContent('build-1', {}))).toBe(
      '{"build":"build-1"}'
    )
  })
})
