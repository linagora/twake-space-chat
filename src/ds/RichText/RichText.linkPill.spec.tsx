/** @jest-environment jsdom */
import { screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { MessageBubble } from '@/ds/MessageBubble/MessageBubble'
import {
  BEFORE,
  declared,
  hoverRules,
  isBlue,
  reachesWith,
  styleRules,
  underlining
} from '@/test/cssRules'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RichText, type RichTextProps } from './RichText'

const email: NonNullable<RichTextProps['email']> = {
  composeLabel: 'Compose an e-mail',
  openInMailLabel: 'Open in Mail',
  mailHref: address => `mailto:${address}`,
  onCompose: () => undefined
}

const parseLink: NonNullable<RichTextProps['parseLink']> = href => {
  const match = /^https:\/\/matrix\.to\/#\/([^/?]+)/.exec(href)
  const id = decodeURIComponent(match?.[1] ?? '')
  return id.startsWith('@') ? { kind: 'user', userId: id } : null
}

const inBubble = (content: ReactElement): void => {
  renderWithTheme(
    <MessageBubble
      isOwn={false}
      author="Alice Martin"
      content={content}
      time="10:31"
      isFirstOfGroup
      isLastOfGroup
    />
  )
}

const PLAIN = 'Docs: https://twake.app/docs or write to ann@twake.app'
const FORMATTED =
  'Docs: <a href="https://twake.app/docs">twake.app/docs</a>, ' +
  '<a href="mailto:ann@twake.app">ann@twake.app</a> ' +
  'and <a href="https://matrix.to/#/%40bob%3Atwake.app">bob</a>'

const renderPlain = (): void => {
  inBubble(<RichText html={null} text={PLAIN} email={email} />)
}

const renderFormatted = (): void => {
  inBubble(
    <RichText
      html={FORMATTED}
      text="Docs: twake.app/docs, ann@twake.app and bob"
      email={email}
      parseLink={parseLink}
      onUserLinkClick={() => undefined}
    />
  )
}

const webLink = (): HTMLElement =>
  screen.getByRole('link', { name: /twake\.app\/docs/ })
const emailLink = (): HTMLElement =>
  screen.getByRole('link', { name: 'ann@twake.app' })

function iconOf(link: Element): string | null {
  const first = [...link.childNodes].find(
    node => node.nodeType !== Node.TEXT_NODE || node.textContent?.trim()
  )
  if (first instanceof Element && first.closest('[aria-hidden="true"]'))
    return first.outerHTML
  const before = styleRules().find(
    rule =>
      reachesWith(rule, BEFORE, link) &&
      /(mask|background)(-image)?\s*:[^;]*url\(/.test(rule.cssText)
  )
  return before?.cssText ?? null
}

function strengthOf(value: string): number {
  const mix = /color-mix\(.*?(\d+(?:\.\d+)?)%/.exec(value)
  if (mix) return Number(mix[1]) / 100
  const rgba = /rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(value)
  if (rgba) return Number(rgba[1])
  if (value.includes('transparent') || value === '') return 0
  return 1
}

const expectBlue = (value: string): void => {
  expect({ value, isBlue: isBlue(value) }).toEqual({ value, isBlue: true })
}

function restBackground(link: HTMLElement): string {
  const computed = getComputedStyle(link).backgroundColor
  if (computed) return computed
  const matches = (rule: CSSStyleRule): boolean => {
    try {
      return link.matches(rule.selectorText)
    } catch {
      return false
    }
  }
  const set = styleRules()
    .filter(rule => !/:hover|::?before|::?after/.test(rule.selectorText))
    .filter(matches)
    .map(rule => declared(rule, 'background-color'))
    .filter((value): value is string => value !== null)
  return set.at(-1) ?? ''
}

function expectPill(link: HTMLElement): void {
  const style = getComputedStyle(link)
  expect(style.textDecorationLine || style.textDecoration).toMatch(/none/)
  expect(style.borderRadius).toBe('4px')
  expect(style.paddingLeft).not.toMatch(/^(0(px)?)?$/)
  expect(style.paddingRight).not.toMatch(/^(0(px)?)?$/)
  expectBlue(style.color)
  const rest = restBackground(link)
  expect(strengthOf(rest)).toBeGreaterThan(0)
  expectBlue(rest)

  const hover = hoverRules(link)
  expect(underlining(hover)).toEqual([])
  const hoverBackgrounds = hover
    .map(rule => declared(rule, 'background-color'))
    .filter((value): value is string => value !== null)
  expect(hoverBackgrounds).not.toEqual([])
  for (const value of hoverBackgrounds) {
    expectBlue(value)
    expect(strengthOf(value)).toBeGreaterThan(strengthOf(rest))
  }
}

describe('RichText in a bubble, a web link of a plain text', () => {
  it('is a blue pill, never underlined, its block stronger on hover', () => {
    renderPlain()

    expectPill(webLink())
  })

  it('shows an icon before its text, hidden from screen readers', () => {
    renderPlain()

    expect(iconOf(webLink())).not.toBeNull()
    expect(screen.getByRole('link', { name: 'https://twake.app/docs' })).toBe(
      webLink()
    )
  })
})

describe('RichText in a bubble, an e-mail address of a plain text', () => {
  it('is a blue pill, never underlined, its block stronger on hover', () => {
    renderPlain()

    expectPill(emailLink())
  })

  it('shows an envelope before the address, not the icon of a web link', () => {
    renderPlain()

    const envelope = iconOf(emailLink())
    expect(envelope).not.toBeNull()
    expect(envelope).not.toBe(iconOf(webLink()))
    expect(screen.getByRole('link', { name: 'ann@twake.app' })).toBe(
      emailLink()
    )
  })
})

describe('RichText in a bubble, the links of a formatted message', () => {
  it('draws a web link as a blue pill with the icon of a link', () => {
    renderFormatted()

    expectPill(webLink())
    expect(iconOf(webLink())).not.toBeNull()
    expect(screen.getByRole('link', { name: 'twake.app/docs' })).toBe(webLink())
  })

  it('draws a mailto: link as a blue pill with an envelope', () => {
    renderFormatted()

    expectPill(emailLink())
    const envelope = iconOf(emailLink())
    expect(envelope).not.toBeNull()
    expect(envelope).not.toBe(iconOf(webLink()))
  })

  it('keeps the mention pill of a person, without an icon', () => {
    renderFormatted()

    const mention = screen.getByRole('link', { name: 'bob' })
    expect(mention.hasAttribute('data-mention')).toBe(true)
    expectPill(mention)
    expect(iconOf(mention)).toBeNull()
  })
})

const LONG =
  'https://www.figma.com/design/6Sf5ux54xWxOjwN3j7gL78/Library-Twake?node-id=4521-18973&t=Zk3pQ9vXbR2mLw8c-1'
const WWW = 'www.figma.com/design/6Sf5ux54xWxOjwN3j7gL78/Library-Twake'

function expectOneLine(link: HTMLElement, text: string, href: string): void {
  expect(link.textContent).toBe(text)
  expect(screen.getByRole('link', { name: text })).toBe(link)
  expect(link.getAttribute('href')).toBe(href)
  expect(link.getAttribute('title')).toBe(href)
  const style = getComputedStyle(link)
  expect(style.whiteSpace).toBe('nowrap')
  expect(style.overflow).toBe('hidden')
  expect(style.textOverflow).toBe('ellipsis')
  expect(style.maxWidth).toBe('100%')
  expect(style.display).toBe('inline-block')
  expect(style.verticalAlign).toMatch(/^(bottom|text-bottom|top)$/)
}

function expectWraps(link: HTMLElement): void {
  const style = getComputedStyle(link)
  expect(style.whiteSpace).not.toBe('nowrap')
  expect(style.textOverflow).not.toBe('ellipsis')
  expect(style.display).not.toBe('inline-block')
  expect(link.hasAttribute('title')).toBe(false)
}

const anchor = (href: string, text: string): string =>
  `<a href="${href.replaceAll('&', '&amp;')}">${text.replaceAll('&', '&amp;')}</a>`

describe.each([
  [
    'a plain text',
    (text: string): ReactElement => (
      <RichText html={null} text={`See ${text} today`} email={email} />
    )
  ],
  [
    'a formatted message, the address left as text',
    (text: string): ReactElement => (
      <RichText
        html={`See ${text.replaceAll('&', '&amp;')} today`}
        text={`See ${text} today`}
        email={email}
      />
    )
  ],
  [
    'a formatted message, the address linked by the sender',
    (text: string): ReactElement => {
      const href = text.startsWith('www.') ? `https://${text}` : text
      return (
        <RichText
          html={`See ${anchor(href, text)} today`}
          text={`See ${text} today`}
          email={email}
        />
      )
    }
  ]
])('RichText in a bubble, a bare address in %s', (_, message) => {
  it.each([
    ['an https:// address', LONG, LONG],
    ['a www. address', WWW, `https://${WWW}`]
  ])('keeps %s on one line, cut by CSS, whole on hover', (__, text, href) => {
    inBubble(message(text))

    expectOneLine(screen.getByRole('link'), text, href)
  })

  it('leaves the text around the pill as it was', () => {
    inBubble(message(LONG))

    const around = screen.getByRole('link').parentElement ?? document.body
    expect(around.textContent).toBe(`See ${LONG} today`)
    const style = getComputedStyle(around)
    expect(style.whiteSpace).not.toBe('nowrap')
    expect(style.textOverflow).not.toBe('ellipsis')
  })
})

describe('RichText in a bubble, the links that are not a bare address', () => {
  it.each([
    ['a label of the author', LONG, 'the mockups of the library'],
    ['a label that is another address', LONG, 'https://www.figma.com'],
    [
      'a mailto: link written whole',
      'mailto:ann@twake.app',
      'mailto:ann@twake.app'
    ],
    ['an e-mail address', 'mailto:ann@twake.app', 'ann@twake.app']
  ])('wraps %s as before, without a title', (_, href, text) => {
    inBubble(<RichText html={anchor(href, text)} text={text} email={email} />)

    expectWraps(screen.getByRole('link'))
  })

  it.each([
    ['an e-mail address', 'ann@twake.app'],
    ['a phone number', '+33 1 23 45 67 89']
  ])('wraps %s of a plain text as before, without a title', (_, text) => {
    inBubble(
      <RichText
        html={null}
        text={text}
        email={email}
        phone={{ callLabel: () => 'Call', copyLabel: 'Copy' }}
      />
    )

    expectWraps(screen.getByRole('link', { name: text }))
  })

  it('wraps a mention as before, without a title', () => {
    renderFormatted()

    expectWraps(screen.getByRole('link', { name: 'bob' }))
  })
})
