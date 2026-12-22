const processor = {
  use: () => processor,
  parse: () => ({ type: 'root', children: [] }),
  runSync: tree => tree
}
module.exports = { unified: () => processor }
