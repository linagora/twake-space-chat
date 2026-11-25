/** @jest-environment jsdom */
// Clément, 2026-11-25: a phone number of a bubble is the same pill as a web
// link and an e-mail address (RichText.linkPill.spec.tsx: blue block and
// text, radius 4 px, padded, never underlined, the block stronger on hover),
// with a phone icon before the number, hidden from screen readers: the name
// of the link stays the number.
import { screen } from '@testing-library/react'

import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import { expectPill, iconOf } from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RichText, type RichTextProps } from './RichText'

const phone: NonNullable<RichTextProps['phone']> = {
  callLabel: number => `Call ${number}`,
  copyLabel: 'Copy'
}
const email: NonNullable<RichTextProps['email']> = {
  composeLabel: 'Compose an e-mail',
  openInMailLabel: 'Open in Mail',
  mailHref: address => `mailto:${address}`,
  onCompose: () => undefined
}

const NUMBER = '+33 1 23 45 67 89'

function renderInBubble(): void {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice Martin"
      content={
        <RichText
          html={null}
          text={`Call ${NUMBER}, see https://twake.app/docs or ann@twake.app`}
          phone={phone}
          email={email}
        />
      }
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
    />
  )
}

const phoneLink = (): HTMLElement =>
  screen.getByRole('link', { name: new RegExp(NUMBER.replace(/\+/g, '\\+')) })

describe('RichText in a bubble, a phone number', () => {
  it('is the blue pill of the links, never underlined, its block stronger on hover', () => {
    renderInBubble()

    expectPill(phoneLink())
  })

  it('shows a phone icon before the number, hidden from screen readers', () => {
    renderInBubble()

    const icon = iconOf(phoneLink())
    expect(icon).not.toBeNull()
    // The name of the link is the number alone
    expect(screen.getByRole('link', { name: NUMBER })).toBe(phoneLink())
  })

  it('has its own icon, neither the link icon nor the envelope', () => {
    renderInBubble()

    const icon = iconOf(phoneLink())
    expect(icon).not.toBeNull()
    const web = iconOf(screen.getByRole('link', { name: /twake\.app\/docs/ }))
    const envelope = iconOf(screen.getByRole('link', { name: 'ann@twake.app' }))
    expect(icon).not.toBe(web)
    expect(icon).not.toBe(envelope)
  })
})
