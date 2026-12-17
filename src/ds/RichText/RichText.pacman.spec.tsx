/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { RichText } from './RichText'

describe('RichText Pac-Man « :v »', () => {
  it.each([
    ['lol :v', 'lol'],
    [':v', ''],
    [':V', ''],
    ['x :V y', 'x']
  ])(
    'draws « %s » with one image named « :v » and keeps the words',
    (text, word) => {
      const { container } = render(<RichText html={null} text={text} />)

      expect(screen.getAllByRole('img', { name: ':v' })).toHaveLength(1)
      if (word) expect(container.textContent).toContain(word)
    }
  )

  it.each(['abc:v', ':vx', 'http://a:v'])(
    'draws no image for « %s »: the emoticon is glued to a word',
    text => {
      const { container } = render(<RichText html={null} text={text} />)

      expect(screen.queryByRole('img', { name: ':v' })).toBeNull()
      expect(container.textContent).toContain(text)
    }
  )

  it('draws it in a formatted message', () => {
    render(<RichText html="<p>ok :v</p>" text="ok :v" />)

    expect(screen.getAllByRole('img', { name: ':v' })).toHaveLength(1)
  })

  it.each([
    ['plain text', null],
    ['a formatted message', '<p>ok :v later</p>']
  ])('puts the image between the words, in %s', (_, html) => {
    const { container } = render(<RichText html={html} text="ok :v later" />)

    const page = container.innerHTML
    const image = page.indexOf('<img')
    expect(page.indexOf('ok')).toBeGreaterThanOrEqual(0)
    expect(page.indexOf('ok')).toBeLessThan(image)
    expect(image).toBeLessThan(page.indexOf('later'))
  })

  it('draws it in the text of a formatted message that sits outside any tag', () => {
    render(<RichText html="ok :v" text="ok :v" />)

    expect(screen.getAllByRole('img', { name: ':v' })).toHaveLength(1)
  })

  it('draws none in inline code', () => {
    const { container } = render(
      <RichText html="<p>ok <code>:v</code></p>" text="ok :v" />
    )

    expect(screen.queryByRole('img', { name: ':v' })).toBeNull()
    expect(container.textContent).toContain(':v')
  })

  it('draws none in a code block', () => {
    const { container } = render(
      <RichText html="<pre><code>:v</code></pre>" text=":v" />
    )

    expect(screen.queryByRole('img', { name: ':v' })).toBeNull()
    expect(container.textContent).toContain(':v')
  })

  it('draws none in the text of a link', () => {
    const { container } = render(
      <RichText html='<p><a href="https://x">:v</a></p>' text=":v" />
    )

    expect(screen.queryByRole('img', { name: ':v' })).toBeNull()
    expect(container.textContent).toContain(':v')
  })
})
