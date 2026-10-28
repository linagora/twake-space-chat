// Stands for `unified`, which twake-mui's Markdown chains at load
// (jest.config.js); no test renders that Markdown
const processor = {
  use: () => processor,
  parse: () => ({ type: 'root', children: [] }),
  runSync: tree => tree
}
module.exports = { unified: () => processor }
