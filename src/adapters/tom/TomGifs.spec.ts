import { parseGifPage } from './TomGifs'

describe('parseGifPage', () => {
  it('prefixes relative URLs with ToM and keeps absolute ones', () => {
    const page = parseGifPage(
      {
        results: [
          {
            id: 'a',
            title: 'Cat',
            preview_url: '/_twake/v1/gifs/media/a/preview?exp=1&sig=2',
            url: 'https://cdn.example/a.gif',
            width: 200,
            height: 100
          },
          { id: 5 }
        ],
        next_page: 2
      },
      'https://tom.example'
    )
    expect(page).toEqual({
      results: [
        {
          id: 'a',
          title: 'Cat',
          previewUrl:
            'https://tom.example/_twake/v1/gifs/media/a/preview?exp=1&sig=2',
          url: 'https://cdn.example/a.gif',
          width: 200,
          height: 100
        }
      ],
      nextPage: 2
    })
  })

  it('answers null for anything else, and no next page on the last', () => {
    expect(parseGifPage({}, 'https://tom.example')).toBeNull()
    expect(
      parseGifPage({ results: [], next_page: null }, 'https://tom.example')
    ).toEqual({ results: [], nextPage: null })
  })
})
