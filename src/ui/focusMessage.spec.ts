/** @jest-environment jsdom */
import { focusMessage, neighbourOfMessage } from './focusMessage'

function list(ids: string[]): void {
  document.body.innerHTML = `<div role="log">${ids
    .map(id => `<div data-message tabindex="-1" id="message-${id}"></div>`)
    .join('')}</div>`
}

describe('neighbourOfMessage', () => {
  it('is the next message, else the previous one', () => {
    list(['a', 'b', 'c'])
    expect(neighbourOfMessage('b')?.id).toBe('message-c')
    expect(neighbourOfMessage('c')?.id).toBe('message-b')
  })

  it('is null for a lone or unknown message', () => {
    list(['a'])
    expect(neighbourOfMessage('a')).toBeNull()
    expect(neighbourOfMessage('zz')).toBeNull()
  })
})

describe('focusMessage', () => {
  it('puts the focus on the bubble', () => {
    list(['a'])
    focusMessage('a')
    expect(document.activeElement?.id).toBe('message-a')
  })

  it('never scrolls the conversation to show the bubble', () => {
    list(['a'])
    const focus = jest.spyOn(HTMLElement.prototype, 'focus')
    focusMessage('a')
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(document.activeElement?.id).toBe('message-a')
    focus.mockRestore()
  })
})
