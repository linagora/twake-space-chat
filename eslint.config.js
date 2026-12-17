import query from '@tanstack/eslint-plugin-query'
import { defineConfig } from 'eslint/config'
import cozyBasics from 'eslint-config-cozy-app/basics'
import jest from 'eslint-plugin-jest'
import jsxA11y from 'eslint-plugin-jsx-a11y-x'
import oxlint from 'eslint-plugin-oxlint'
// eslint-disable-next-line import/no-extraneous-dependencies -- comes with eslint-config-cozy-app; an explicit devDependency fails npm's peer check on ESLint 10
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

import ratchets from './scripts/eslint-ratchets.js'

// Hexagonal boundaries (twake-react-app §4): dependencies point inwards.
// Local imports go through the `@/` alias so that the layer is visible.
const PARENT_RELATIVE = {
  regex: '^\\.\\./',
  message: 'Import through the @/ alias, not a parent-relative path.'
}

const DOMAIN_IMPORTS = {
  patterns: [
    PARENT_RELATIVE,
    {
      regex: '^(?!@/domain/|\\./)',
      message: 'domain/ imports nothing but domain/: no library, no I/O.'
    }
  ]
}

const APPLICATION_IMPORTS = {
  patterns: [
    PARENT_RELATIVE,
    {
      regex: '^(?!@/domain/|@/application/|\\./)',
      message: 'application/ imports domain/ and application/ only.'
    }
  ]
}

const NO_POSTHOG = {
  name: 'posthog-js',
  message:
    'No app imports posthog-js: events go to the server, which publishes them (twake-react-app §12).'
}

const LIVEKIT_ONLY_IN_ITS_ADAPTER = {
  name: 'livekit-client',
  message:
    'Only adapters/livekit/ imports livekit-client: use the CallMedia port.'
}

const SENTRY_ONLY_IN_ITS_ADAPTER = {
  name: '@sentry/react',
  message:
    'Only adapters/sentry/ imports @sentry/react: go through app/errorReporting.'
}

const SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER = {
  name: '@linagora/twake-feedback/sentry',
  message:
    'Only adapters/sentry/ imports @linagora/twake-feedback/sentry: go through app/errorReporting.'
}

const MATRIX_ONLY_IN_ITS_ADAPTER = {
  group: ['matrix-js-sdk', 'matrix-js-sdk/*', '@matrix-org/*'],
  message:
    'Only adapters/matrix/ imports matrix-js-sdk: protocol types stay there (AGENTS.md).'
}

const MUI_ONLY_THROUGH_TWAKE_MUI = {
  group: ['@mui/*', 'cozy-ui', 'cozy-ui/*'],
  message: 'Import from @linagora/twake-mui only.'
}

const NO_ADAPTERS_IN_UI = {
  regex: '^@/adapters/',
  message: 'ui/ goes through the use cases of ChatApp: no adapters/ import.'
}

const NO_TEST_HELPERS = {
  regex: '^@/test/',
  message: 'src/test/ is for specs: production code never imports it.'
}

const DS_LAYERS = {
  regex: '^(@/|(\\.\\./)+)(domain|application|adapters|ui|app)/',
  message:
    'ds/ imports no other layer: pass labels, values and functions as props.'
}

const LIBRARIES_IN_THEIR_ADAPTER = [
  NO_POSTHOG,
  LIVEKIT_ONLY_IN_ITS_ADAPTER,
  SENTRY_ONLY_IN_ITS_ADAPTER,
  SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER
]

const ADAPTERS_PATTERNS = [
  PARENT_RELATIVE,
  NO_TEST_HELPERS,
  {
    regex: '^@/(ui|app|ds)/',
    message: 'adapters/ implement the ports: no ui/, app/ or ds/ import.'
  }
]

const ADAPTERS_IMPORTS = {
  paths: LIBRARIES_IN_THEIR_ADAPTER,
  patterns: [...ADAPTERS_PATTERNS, MATRIX_ONLY_IN_ITS_ADAPTER]
}

const BASE_SYNTAX = [
  {
    selector: 'ExportDefaultDeclaration',
    message: 'Named exports only (twake-javascript-conventions).'
  },
  {
    // The assistant is drawn by its animation everywhere (Clément, 2026-12-15)
    selector:
      'ImportDeclaration[source.value="@linagora/twake-icons"] > ImportSpecifier[imported.name="Assistant"]',
    message:
      'Use <AssistantIcon size={…} /> of ds/AssistantIcon: the assistant shows its animation, never the still icon.'
  },
  {
    selector: 'TSEnumDeclaration',
    message: 'Use a string union instead of an enum.'
  },
  {
    selector:
      'TSAsExpression > TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]',
    message: 'No `as unknown as T`: fix the type model instead.'
  }
]

// Apart so that ds/skipOffScreen.ts and the specs, which write the value, keep
// the rest
const SKIP_OFF_SCREEN = {
  selector:
    'Property:matches([key.name="contentVisibility"], [key.value=/^content-?visibility$/i])',
  message:
    'Use skipOffScreen() of ds/skipOffScreen: an older Safari makes a list jump when the page is zoomed out.'
}

const FORBIDDEN_SYNTAX = [...BASE_SYNTAX, SKIP_OFF_SCREEN]

// A touch screen has no hover: the browser fakes one on the first tap and
// leaves it there (D634). A hover of `src/ds/` is under `[CAN_HOVER]`, or
// resets itself under `[CANNOT_HOVER]` (a MUI button). Apart, and only for
// ds/, which has its own block below (after FORBIDDEN_SYNTAX, since
// `no-restricted-syntax` of a later block replaces the whole list).
const BARE_HOVER = {
  selector:
    'Property[key.value=/:hover/]:not(Property[computed=true][key.name="CAN_HOVER"] Property):not(:has(Property[computed=true][key.name="CANNOT_HOVER"]))',
  message:
    "A bare ':hover' stays on after a tap on a touch screen: put it under [CAN_HOVER] of src/ds/hover.ts, or reset it under [CANNOT_HOVER] (a MUI button). Deliberate: eslint-disable-next-line with the reason."
}

// A failure that vanishes leaves nothing to read in the field (issue 738):
// use the error (report it, map it to a code with its cause) or say why it
// is expected. The sites older than the rule are in eslint-suppressions.json,
// which can only shrink.
const SILENT_CATCH = [
  {
    selector: 'CatchClause[param=null]',
    message:
      'A catch without the error drops its cause: report it, or say why it is expected: `catch (error) { ignoreExpected(error, why) }` of @/domain/expected (never a disable comment).'
  },
  {
    selector:
      'CallExpression[callee.property.name="catch"] > ArrowFunctionExpression[params.length=0]',
    message:
      'A .catch() that ignores the error drops its cause: report it, or say why it is expected: `.catch(expected(why))` of @/domain/expected (never a disable comment).'
  }
]

export default defineConfig(
  {
    ignores: [
      'dist/',
      'coverage/',
      'node_modules/',
      'e2e/',
      '.claude/',
      '.worktrees/'
    ]
  },

  ...cozyBasics,

  ...query.configs['flat/recommended'],

  // import/order: the alias is local code, ordered before sibling files
  { settings: { 'import/internal-regex': '^@/' } },

  {
    // Safari before 15.4 and pages outside a secure context have no
    // crypto.randomUUID: the app broke there (Sentry, staging-b2c, 2026-12-11)
    files: ['src/**/*.{ts,tsx}', 'public/**/*.js'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'crypto',
          property: 'randomUUID',
          message:
            'Missing in Safari < 15.4 and outside a secure context: use randomId of src/domain/randomId (getRandomValues in a service worker).'
        }
      ]
    }
  },

  {
    files: ['**/*.{ts,tsx}'],
    // The type-aware rules run in Oxlint (.oxlintrc.json): ESLint parses
    // without the types, which took it four minutes in the CI
    extends: [...tseslint.configs.strict, ...tseslint.configs.stylistic],
    rules: {
      // The TypeScript rule replaces the core one
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ],
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        {
          allowExpressions: true,
          allowTypedFunctionExpressions: true,
          allowHigherOrderFunctions: true
        }
      ],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'inline-type-imports' }
      ],
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['info', 'warn', 'error'] }],
      'no-restricted-syntax': ['error', ...FORBIDDEN_SYNTAX]
    }
  },

  {
    // Hooks rules (#742). Today's exhaustive-deps violations are frozen in
    // eslint-suppressions.json, which may only shrink (scripts/check-suppressions.mjs).
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error'
    }
  },

  {
    // Quality gates (D582), a ratchet: today's sites are frozen in
    // eslint-suppressions.json, which may only shrink (scripts/check-suppressions.mjs).
    // complexity 10: CRAP is never below the cyclomatic complexity, so a function
    // above 10 cannot pass ub-mode's crapper limit (CRAP < 10) whatever its
    // coverage; ESLint's default is 20.
    // max-lines 300 code lines: ESLint's default, which the Airbnb base also
    // uses (but keeps off). Known ceiling: max-lines reports once per file, so
    // a frozen file can still grow; a new file is held at 300.
    // Production code only: specs, test utils and port contract suites are out.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/test/**',
      'src/application/ports/contracts/**',
      '**/*.spec.{ts,tsx}'
    ],
    rules: {
      complexity: ['error', 10],
      'max-lines': [
        'error',
        { max: 300, skipBlankLines: true, skipComments: true }
      ]
    }
  },

  {
    // Ratchets of issues 737, 739 and 743: today's sites are frozen in
    // eslint-suppressions.json, which may only shrink. Production code only.
    // A module-level `let`; web storage outside the browser adapters; a
    // literal query key outside src/ui/queries.ts; `as never` in an adapter.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/test/**', '**/*.spec.{ts,tsx}'],
    plugins: { ratchets },
    rules: {
      'ratchets/no-module-let': 'error',
      'ratchets/no-expected-disable': 'error',
      'no-restricted-globals': [
        'error',
        {
          name: 'localStorage',
          message:
            'Web storage is read and written by an adapter (src/adapters/browser/), with its key in STORAGE_KEYS.'
        },
        {
          name: 'sessionStorage',
          message:
            'Web storage is read and written by an adapter (src/adapters/browser/), with its key in STORAGE_KEYS.'
        }
      ]
    }
  },
  {
    files: ['src/adapters/browser/**/*.ts'],
    rules: { 'no-restricted-globals': 'off' }
  },
  {
    files: ['src/adapters/**/*.ts'],
    ignores: ['src/test/**', '**/*.spec.ts', 'src/adapters/**/integration/**'],
    plugins: { ratchets },
    rules: { 'ratchets/no-as-never': 'error' }
  },
  {
    files: ['src/ui/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.{ts,tsx}', 'src/ui/queries.ts'],
    plugins: { ratchets },
    rules: { 'ratchets/no-literal-query-key': 'error' }
  },

  {
    // The rest of src/; the blocks below repeat the pattern with their own
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/test/**', '**/*.spec.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [NO_TEST_HELPERS] }]
    }
  },

  {
    // No inline style, no sx, no raw MUI outside the design system (section 5)
    files: ['src/ui/**/*.tsx', 'src/app/**/*.tsx'],
    plugins: { 'jsx-a11y-x': jsxA11y },
    rules: {
      ...jsxA11y.configs.strict.rules,
      'no-restricted-syntax': [
        'error',
        ...FORBIDDEN_SYNTAX,
        {
          selector: 'JSXAttribute[name.name="sx"]',
          message:
            'No sx outside src/ds/: use twake-mui props or a ds component.'
        },
        {
          selector: 'JSXAttribute[name.name="style"]',
          message: 'No inline style: use twake-mui props or twake-css classes.'
        }
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: LIBRARIES_IN_THEIR_ADAPTER,
          patterns: [
            MUI_ONLY_THROUGH_TWAKE_MUI,
            MATRIX_ONLY_IN_ITS_ADAPTER,
            NO_TEST_HELPERS
          ]
        }
      ]
    }
  },
  {
    files: ['src/app/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: LIBRARIES_IN_THEIR_ADAPTER,
          patterns: [MATRIX_ONLY_IN_ITS_ADAPTER, NO_TEST_HELPERS]
        }
      ]
    }
  },
  {
    // The screens call the use cases of ChatApp; their specs may wire adapters
    files: ['src/ui/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: LIBRARIES_IN_THEIR_ADAPTER,
          patterns: [
            MUI_ONLY_THROUGH_TWAKE_MUI,
            MATRIX_ONLY_IN_ITS_ADAPTER,
            NO_ADAPTERS_IN_UI,
            NO_TEST_HELPERS
          ]
        }
      ]
    }
  },
  {
    files: ['src/{adapters,app}/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...FORBIDDEN_SYNTAX, ...SILENT_CATCH]
    }
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', DOMAIN_IMPORTS] }
  },
  {
    files: ['src/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', APPLICATION_IMPORTS] }
  },
  {
    files: ['src/adapters/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', ADAPTERS_IMPORTS] }
  },

  {
    files: ['src/adapters/matrix/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: LIBRARIES_IN_THEIR_ADAPTER, patterns: ADAPTERS_PATTERNS }
      ]
    }
  },
  {
    files: ['src/adapters/livekit/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            NO_POSTHOG,
            SENTRY_ONLY_IN_ITS_ADAPTER,
            SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER
          ],
          patterns: ADAPTERS_IMPORTS.patterns
        }
      ]
    }
  },
  {
    files: ['src/adapters/sentry/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [NO_POSTHOG, LIVEKIT_ONLY_IN_ITS_ADAPTER],
          patterns: ADAPTERS_IMPORTS.patterns
        }
      ]
    }
  },

  {
    // Queries are typed by queryOptions: that is their contract
    files: ['src/ui/queries.ts'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' }
  },
  {
    // Hover only with a mouse (D634). Before the block of skipOffScreen,
    // which keeps BASE_SYNTAX alone for its own files
    files: ['src/ds/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...FORBIDDEN_SYNTAX, BARE_HOVER]
    }
  },
  {
    // The one place that writes `contentVisibility`, and the specs that expect
    // it with their helper
    files: [
      'src/ds/skipOffScreen.ts',
      'src/ds/**/*.skipOffScreen.spec.tsx',
      'src/test/skippedOffScreen.ts'
    ],
    rules: { 'no-restricted-syntax': ['error', ...BASE_SYNTAX] }
  },
  {
    // Tool configuration files: their tools expect a default export
    files: ['rsbuild.config.ts', 'jest*.config.js'],
    rules: { 'no-restricted-syntax': 'off' }
  },

  {
    // eslint-config-cozy-app already registers the jest plugin
    files: ['**/*.spec.ts'],
    rules: {
      ...jest.configs['flat/recommended'].rules,
      'jest/no-restricted-matchers': [
        'error',
        {
          toMatchSnapshot: 'No snapshot tests (twake-frontend-testing).',
          toMatchInlineSnapshot: 'No snapshot tests (twake-frontend-testing).'
        }
      ],
      // Specs wire in-memory adapters into the code under test
      'no-restricted-imports': 'off'
    }
  },
  {
    // ds/ is presentation only (twake-react-app §5): labels, values and
    // functions arrive as props
    files: ['src/ds/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [NO_TEST_HELPERS, DS_LAYERS] }
      ]
    }
  },
  {
    // The specs of ds/ render through src/test/
    files: ['src/ds/**/*.spec.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [DS_LAYERS] }] }
  },
  {
    // The specs of the screens wire the adapters of src/test/fakes/
    files: ['src/ui/**/*.spec.tsx'],
    rules: { 'no-restricted-imports': 'off' }
  },
  {
    // Helpers of the integration specs start the whole app, as specs do
    files: ['src/adapters/**/integration/*.ts'],
    rules: { 'no-restricted-imports': 'off' }
  },

  // Oxlint runs first (npm run lint) and owns every rule it implements;
  // ESLint keeps the rest: no-restricted-syntax, no-restricted-imports by
  // folder, react-hooks/exhaustive-deps and its baseline, import order
  ...oxlint.buildFromOxlintConfigFile('./.oxlintrc.json'),
  // A disable comment may serve Oxlint alone
  { linterOptions: { reportUnusedDisableDirectives: 'off' } }
)
