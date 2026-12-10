/** @jest-environment jsdom */
import { selectedTextIn } from './useMessageSelection'

function select(node: Node, from: number, to: number): void {
  const range = document.createRange()
  range.setStart(node, from)
  range.setEnd(node, to)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

describe('selectedTextIn', () => {
  let root: HTMLElement

  beforeEach(() => {
    root = document.createElement('div')
    root.innerHTML =
      '<div data-testid="message-quote">Quoted words</div><p>Plan of the week</p>'
    document.body.append(root)
  })

  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    root.remove()
  })

  const body = (): Text => root.querySelector('p')?.firstChild as Text

  it('is the text selected in the root, trimmed', () => {
    select(body(), 4, 12)

    expect(selectedTextIn(root)).toBe('of the')
  })

  it('is empty without a selection, or with a caret only', () => {
    expect(selectedTextIn(root)).toBe('')

    select(body(), 3, 3)

    expect(selectedTextIn(root)).toBe('')
  })

  it('is empty for a selection outside the root, or without root', () => {
    const outside = document.createElement('p')
    outside.textContent = 'Elsewhere'
    document.body.append(outside)
    select(outside.firstChild as Text, 0, 4)

    expect(selectedTextIn(root)).toBe('')
    expect(selectedTextIn(null)).toBe('')
    outside.remove()
  })

  it('is empty for a selection in the quoted message', () => {
    const quote = root.querySelector('[data-testid="message-quote"]')
    select(quote?.firstChild as Text, 0, 6)

    expect(selectedTextIn(root)).toBe('')
  })
})
