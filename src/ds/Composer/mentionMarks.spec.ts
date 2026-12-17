import { eraseMention } from './mentionMarks'

describe('eraseMention', () => {
  const backspace = {
    key: 'Backspace',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false
  }

  it('leaves Backspace to the browser while the field has no handle yet', () => {
    expect(eraseMention(backspace, 'Hi Ada', null, /(Ada)/gu)).toBeNull()
  })
})
