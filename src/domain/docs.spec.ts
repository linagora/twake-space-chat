// « Create a document » from a message and Docs links in Chat: what the
// intent CREATE of Twake Docs opens with, what it gives back, and which links
// open the intent OPEN. The text of a message is written by anyone, the
// answer of Docs is untrusted.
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
    `http://docs.twake.test/docs/${ID}/`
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
