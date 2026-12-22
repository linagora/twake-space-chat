// that its frozen sites (eslint-suppressions.json) count apart and can only
const bySelector = (selector, message) => ({
  meta: { type: 'problem', schema: [], messages: { found: message } },
  create: context => ({
    [selector]: node => {
      context.report({ node, messageId: 'found' })
    }
  })
})

const noExpectedDisable = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      found:
        'Do not disable no-restricted-syntax for an expected failure: `.catch(expected(why))` or `ignoreExpected(error, why)` of @/domain/expected.'
    }
  },
  create: context => ({
    Program: () => {
      for (const comment of context.sourceCode.getAllComments())
        if (
          /eslint-disable.*no-restricted-syntax.*expected:/.test(comment.value)
        )
          context.report({ loc: comment.loc, messageId: 'found' })
    }
  })
}

export default {
  rules: {
    'no-expected-disable': noExpectedDisable,
    'no-module-let': bySelector(
      'Program > VariableDeclaration[kind="let"], Program > ExportNamedDeclaration > VariableDeclaration[kind="let"]',
      'A module-level `let` is state every test and every account shares: keep it in a closure, a class or a store.'
    ),
    'no-as-never': bySelector(
      'TSAsExpression > TSNeverKeyword',
      'No `as never` in an adapter: type the value (sdkTypes.d.ts augments the SDK event maps).'
    ),
    'no-literal-query-key': bySelector(
      'Property[key.name="queryKey"] > ArrayExpression',
      'A query key comes from chatKeys (src/ui/queries.ts), never an array written at the call.'
    )
  }
}
