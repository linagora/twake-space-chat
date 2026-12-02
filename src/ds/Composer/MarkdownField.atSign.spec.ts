/** @jest-environment jsdom */
// Clément, 2026-12-02: the pill of a person shows « @ » before the name, in
// the composer too. The « @ » is drawn by CSS from the attribute of the mark;
// the text of the field, so what is sent, stays as typed.
import { markdownHtml } from './MarkdownField'

const names = (...picked: string[]): RegExp =>
  new RegExp(`(${picked.join('|')})`, 'gu')

const marks = (html: string): { text: string; at: (string | null)[] } => {
  const field = document.createElement('div')
  field.innerHTML = html
  return {
    text: field.textContent,
    at: [...field.querySelectorAll('[data-mention]')].map(mark =>
      mark.getAttribute('data-mention')
    )
  }
}

describe('markdownHtml, « @ » before a name picked', () => {
  it('asks for it on a name that does not start with « @ »', () => {
    expect(marks(markdownHtml('hi Ada', names('Ada'))).at).toEqual(['@'])
  })

  it('does not double it on a piece that starts with « @ »', () => {
    expect(marks(markdownHtml('hi @room', names('@room'))).at).toEqual([''])
  })

  it('never asks for it on a room, which starts with « # »', () => {
    expect(marks(markdownHtml('see #general', names('#general'))).at).toEqual([
      ''
    ])
  })

  it('decides each mark by its own piece', () => {
    expect(
      marks(markdownHtml('Ada @Bob #room', names('Ada', '@Bob', '#room'))).at
    ).toEqual(['@', '', ''])
  })

  it('leaves the text of the field as typed', () => {
    expect(
      marks(markdownHtml('hi Ada, and @room', names('Ada', '@room'))).text
    ).toBe('hi Ada, and @room')
  })
})
