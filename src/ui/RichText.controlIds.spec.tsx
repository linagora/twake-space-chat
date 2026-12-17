/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { RichText } from '@/ds/RichText/RichText'

import { resolveClickTarget } from './analyticsCapture'

const HREF = 'https://zorglink.test/vexmira'

describe('a link of a message names its click', () => {
  it.each<[string, ReactElement]>([
    [
      'in a formatted body',
      <RichText key="html" html={`<p><a href="${HREF}">see</a></p>`} text="" />
    ],
    ['found in a plain text', <RichText key="text" html={null} text={HREF} />]
  ])('%s, by its own static id', (_case, text) => {
    render(<div data-testid="message-bubble">{text}</div>)
    const link = screen.getByRole('link')

    const target = resolveClickTarget(link)?.target ?? ''

    expect(link.closest('[data-testid]')).toBe(link)
    expect(target).not.toBe('unknown')
    expect(target).not.toMatch(/zorglink|vexmira/)
  })
})

describe('a click on the words of a link of a message', () => {
  it.each([
    ['in bold', `<p><a href="${HREF}"><strong>see</strong></a></p>`],
    [
      'with a test id of the sender',
      `<p><a href="${HREF}"><span data-testid="zorg-vexmira">see</span></a></p>`
    ],
    [
      'wrapped by the sender in a test id',
      `<p data-testid="zorg-vexmira"><span data-testid="zorg-vexmira"><a href="${HREF}">see</a></span></p>`
    ],
    ['of a bare address in a formatted body', `<p><em>${HREF}</em></p>`]
  ])('%s, is named message-link', (_case, html) => {
    render(
      <div data-testid="message-bubble">
        <RichText html={html} text="" />
      </div>
    )
    const words = screen.getByRole('link').firstChild as Node
    const node = words instanceof Element ? words : words.parentElement

    expect(resolveClickTarget(node)?.target).toBe('message-link')
  })
})

describe('a click on « @room » of a message', () => {
  it.each<[string, ReactElement]>([
    [
      'in a plain text',
      <RichText
        key="text"
        html={null}
        text="hello @room"
        everyone
        onEveryoneClick={() => undefined}
      />
    ],
    [
      'in a formatted body',
      <RichText
        key="html"
        html="<p>hello @room</p>"
        text=""
        everyone
        onEveryoneClick={() => undefined}
      />
    ]
  ])('%s is named message-room-mention', (_case, text) => {
    render(<div data-testid="message-bubble">{text}</div>)

    const pill = screen.getByRole('button', { name: '@room' })

    expect(resolveClickTarget(pill)?.target).toBe('message-room-mention')
  })

  it('is not named when it opens nothing', () => {
    render(
      <div data-testid="message-bubble">
        <RichText html={null} text="hello @room" everyone />
      </div>
    )

    expect(screen.queryByTestId('message-room-mention')).toBeNull()
  })
})
