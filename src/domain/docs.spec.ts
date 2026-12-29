// « Create a document » from a message and Docs links in Chat: what the
// intent CREATE of Twake Docs opens with, what it gives back, and which links
// open the intent OPEN. The text of a message is written by anyone, the
// answer of Docs is untrusted.
import { execFileSync } from 'node:child_process'

import {
  docsDraftOf,
  docsTitleOf,
  isDocsLink,
  readCreatedDoc,
  TITLE_MAX_LENGTH
} from './docs'

const DOCS = 'https://docs.twake.test'
const ID = '0b9f2c1e-7a3d-4c55-9e01-5d2f6a8b1c34'

describe('docsTitleOf', () => {
  it('is the first line that holds something, trimmed', () => {
    expect(docsTitleOf('\n \r\n  Plan of the week  \nMonday')).toBe(
      'Plan of the week'
    )
  })

  it('is empty for a text with nothing', () => {
    expect(docsTitleOf(' \n\t')).toBe('')
  })

  it('keeps a line of 80 characters whole', () => {
    const line = 'a'.repeat(TITLE_MAX_LENGTH)

    expect(docsTitleOf(line)).toBe(line)
  })

  it('cuts a longer line to 80 characters with an ellipsis', () => {
    const title = docsTitleOf('word '.repeat(40))

    expect(title).toHaveLength(TITLE_MAX_LENGTH)
    expect(title.endsWith('…')).toBe(true)
  })

  it('never leaves half of an emoji', () => {
    const title = docsTitleOf(`${'a'.repeat(TITLE_MAX_LENGTH - 2)}😀😀`)

    expect(title).toBe(`${'a'.repeat(TITLE_MAX_LENGTH - 2)}…`)
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/)
  })
})

describe('docsDraftOf', () => {
  const LINK = 'https://chat.twake.test/rooms/!r%3At?event=%24m'

  it('ends the text with a link back to the message', () => {
    expect(
      docsDraftOf({
        text: 'Plan of the week\n\n- Monday',
        link: LINK,
        label: 'From a message in Twake Chat'
      })
    ).toEqual({
      title: 'Plan of the week',
      content: `Plan of the week\n\n- Monday\n\n[From a message in Twake Chat](${LINK})`
    })
  })

  it('keeps a link with parentheses in one piece of markdown', () => {
    const { content } = docsDraftOf({
      text: 'Hi',
      link: 'https://chat.twake.test/rooms/r?event=(1)',
      label: 'From'
    })

    expect(content).toBe(
      'Hi\n\n[From](https://chat.twake.test/rooms/r?event=%281%29)'
    )
  })

  it('makes an image of the message a link, so that opening the document loads nothing', () => {
    const { content } = docsDraftOf({
      text: 'See ![chart](https://tracker.example.com/p.png) and ![](x.png)',
      link: LINK,
      label: 'From'
    })

    expect(content).toBe(
      `See [chart](https://tracker.example.com/p.png) and [](x.png)\n\n[From](${LINK})`
    )
  })

  /** The HTML a CommonMark reader makes of `markdown`, raw HTML kept. */
  function rendered(markdown: string): string {
    return execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { micromark } from 'micromark'; let s = ''; process.stdin.on('data', d => { s += d }).on('end', () => { process.stdout.write(micromark(s, { allowDangerousHtml: true })) })"
      ],
      { input: markdown, encoding: 'utf8' }
    )
  }

  // Code is not told apart: markdown splits it by blocks, which no pattern
  // follows, and the text goes to another editor anyway
  it.each([
    [
      'prose',
      'See ![p](https://t.example/1.png) and <img src="https://t.example/1.png">'
    ],
    [
      'code',
      'Write `![a](https://t.example/a.png)` and\n```\n![b](https://t.example/b.png)\n```'
    ],
    ['inline tildes', 'See ~~~ ![p](https://t.example/2.png) ~~~'],
    [
      'a span across an empty line',
      '`a\n\n![p](https://t.example/3.png)\n\nb`'
    ],
    [
      'a tag in a span across an empty line',
      '`a\n\n<img src="https://t.example/4.png">\n\nb`'
    ],
    [
      'a fence whose info has a backtick',
      '``` a`b\n![p](https://t.example/5.png)'
    ],
    ['a span opened in a quote', '> `a\n\n![p](https://t.example/6.png) `'],
    ['an indented fence', '   ```\n![p](https://t.example/7.png)\n   ```']
  ])('loads no image once read as markdown, in %s', (_name, text) => {
    const { content } = docsDraftOf({ text, link: LINK, label: 'From' })

    expect(rendered(content)).not.toMatch(/<img/i)
  })

  it('keeps a code sample readable, its image a link and its tag text', () => {
    const { content } = docsDraftOf({
      text: 'Write `![a](a.png)` or `<b>`',
      link: LINK,
      label: 'From'
    })

    expect(content).toBe(`Write \`[a](a.png)\` or \`\\<b>\`\n\n[From](${LINK})`)
  })

  it.each([
    ['a tilde fence left open', '~~~\nsample'],
    ['a backtick fence left open', 'Look:\n```js\nconst a = 1'],
    ['a longer fence left open', '````\n```\ninner'],
    ['an indented fence left open', '   ~~~\nsample'],
    ['a closed fence', '```\nsample\n```'],
    ['a fence in a quote', '> ```\n> sample'],
    ['code indented by four spaces', '    ~~~\n    sample'],
    ['a fence left open in a list item', '- x\n  ```\n  code'],
    ['a fence left open in a numbered item', '1. x\n   ~~~\n   code'],
    ['an indented longer fence left open', '  ~~~~\nsample'],
    // U+2028 ends no line in markdown: it belongs to the info of a fence and
    // keeps a fence from closing
    ['a fence whose info is a line separator', '~~~\u2028\nsample'],
    ['a closing fence followed by a line separator', '~~~\nx\n~~~\u2028'],
    ['no code', 'Plan of the week']
  ])('ends with a link back to the message after %s', (_name, text) => {
    const { content } = docsDraftOf({ text, link: LINK, label: 'From' })

    expect(rendered(content)).toContain(`<a href="${LINK}">From</a>`)
  })

  it('closes a fence left open with the same fence, and no other', () => {
    expect(
      docsDraftOf({ text: '````\nsample', link: LINK, label: 'From' }).content
    ).toBe(`\`\`\`\`\nsample\n\`\`\`\`\n\n[From](${LINK})`)
    expect(
      docsDraftOf({ text: '```\nsample\n```', link: LINK, label: 'From' })
        .content
    ).toBe(`\`\`\`\nsample\n\`\`\`\n\n[From](${LINK})`)
  })

  it('reads a long run of tildes at once', () => {
    const started = performance.now()

    docsDraftOf({ text: `${'~'.repeat(60_000)}\u2028`, link: LINK, label: 'F' })

    expect(performance.now() - started).toBeLessThan(500)
  }, 20_000)
})

describe('isDocsLink', () => {
  it.each([
    `${DOCS}/docs/${ID}`,
    `${DOCS}/docs/${ID}/`,
    `${DOCS}/docs/${ID.toUpperCase()}/?x=1#top`
  ])('takes %s', href => {
    expect(isDocsLink(href, DOCS)).toBe(true)
  })

  it.each([
    `${DOCS}/docs/`,
    `${DOCS}/docs/not-an-id/`,
    `${DOCS}/docs/${ID}x`,
    `${DOCS}/create/`,
    `${DOCS}.evil.test/docs/${ID}/`,
    `https://evil.test/docs/${ID}/`,
    `http://docs.twake.test/docs/${ID}/`,
    `${DOCS}/docs/${ID}/../../settings`,
    `${DOCS}/docs/${ID}/%2e%2e/settings`,
    `${DOCS}/docs/${ID}/share`,
    `${DOCS}/docs/${ID}//`
  ])('leaves %s to the browser', href => {
    expect(isDocsLink(href, DOCS)).toBe(false)
  })

  it('takes nothing without Twake Docs', () => {
    expect(isDocsLink(`${DOCS}/docs/${ID}/`, null)).toBe(false)
  })
})

describe('readCreatedDoc', () => {
  it('reads the document created', () => {
    const doc = { id: ID, url: `${DOCS}/docs/${ID}/` }

    expect(readCreatedDoc({ ...doc, extra: 1 }, DOCS)).toEqual(doc)
  })

  it.each([
    null,
    undefined,
    'text',
    {},
    { id: ID },
    { id: 1, url: `${DOCS}/docs/${ID}/` },
    { id: ID, url: 'javascript:alert(1)' },
    { id: ID, url: `https://evil.test/docs/${ID}/` }
  ])('reads %j as nothing', result => {
    expect(readCreatedDoc(result, DOCS)).toBeNull()
  })
})
