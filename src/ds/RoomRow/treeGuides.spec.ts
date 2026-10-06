import { treeGuides } from './RoomRow'

describe('treeGuides', () => {
  it('draws no line for the last child of a space at the top', () => {
    expect(treeGuides([true], 'grey')).toEqual({})
  })

  it('goes on down from the elbow only to a sibling below', () => {
    expect(treeGuides([false], 'grey')).toMatchObject({
      backgroundSize: '2px 50%',
      backgroundPosition: '26px 100%'
    })
  })

  it('keeps the line of a space above only while it has a sibling below', () => {
    expect(treeGuides([false, true], 'grey')).toMatchObject({
      backgroundSize: '2px 100%',
      backgroundPosition: '26px 0'
    })
  })

  it('draws the last level whole under a thread', () => {
    expect(treeGuides([false], 'grey', false)).toMatchObject({
      backgroundSize: '2px 100%'
    })
  })
})
