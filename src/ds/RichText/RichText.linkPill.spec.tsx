/** @jest-environment jsdom */
// Clément, 2026-11-25 (choice 1-B of the mockup « Liens et pseudos »): a web
// link and an e-mail address of a bubble are drawn as a pill with an icon,
// the shape of the mention pill (radius 4 px, a small padding, never
// underlined) in the blue of the app: a link icon before a web link, an
// envelope before an e-mail address; the block stronger on hover. A mention
// keeps its own pill, without an icon. The icon is hidden from screen
// readers: the name of the link stays its text.
//
// jsdom applies no `:hover` and no media query: the hover is read from the
// rules of the page, as MessageBubble.avatarHover.spec.tsx does. The links
// are drawn inside a bubble, whose own rule on links is part of what the
// reader sees. The dark theme is left to the e2e (link-pill.e2e.ts): MUI
// writes it under `*:where([data-theme="dark"]) &`, which jsdom does not
// cascade.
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

// Stands for the parser of the app: matrix.to, ids decoded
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

/**
 * The icon drawn before the text of the link: its first child when that is
 * an element hidden from screen readers, else a `::before` that paints an
 * image. Null when there is none.
 */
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

/** How much of the colour shows: the percentage of a `color-mix()`, the
 * alpha of rgba(), 1 for an opaque colour. */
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

/** The block of the link at rest: the last rule that reaches the link and
 * sets it, when jsdom computes none. */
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

/** The pill: blue block and text, radius 4 px, padded, never underlined,
 * the block stronger on hover. */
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
  // Never underlined, on hover either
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
    // The name of the link is its text alone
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
    // The shape the links take after: the mention pill
    expectPill(mention)
    expect(iconOf(mention)).toBeNull()
  })
})
