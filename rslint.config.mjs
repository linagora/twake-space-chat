import { defineConfig, globals } from '@rslint/core'

import ratchets from './scripts/eslint-ratchets.js'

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

const TEAMS_JS_ONLY_IN_ITS_ADAPTER = {
  name: '@microsoft/teams-js',
  message:
    'Only adapters/teams/ imports @microsoft/teams-js: go through app/teamsTab.'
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
  SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER,
  TEAMS_JS_ONLY_IN_ITS_ADAPTER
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
    selector:
      'ImportDeclaration[source.value="@linagora/twake-icons"] > ImportSpecifier[imported.name=/^(Assistant|Ai)$/]',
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

const SKIP_OFF_SCREEN = {
  selector:
    'Property:matches([key.name="contentVisibility"], [key.value=/^content-?visibility$/i])',
  message:
    'Use skipOffScreen() of ds/skipOffScreen: an older Safari makes a list jump when the page is zoomed out.'
}

const FORBIDDEN_SYNTAX = [...BASE_SYNTAX, SKIP_OFF_SCREEN]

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

// Rslint runs the rules Oxlint does not (.oxlintrc.json holds the typed
// rules, jsx-a11y, jest, prettier and TanStack Query)
const config = [
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'node_modules/**',
      'e2e/**',
      '.claude/**',
      '.worktrees/**'
    ]
  },

  {
    plugins: ['import', 'promise'],
    settings: { 'import/internal-regex': '^@/' },
    rules: {
      'no-dupe-args': 'error',
      'no-octal': 'error',
      'no-useless-assignment': 'error',
      'promise/no-return-in-finally': 'warn',
      'import/no-extraneous-dependencies': 'error',
      'import/order': [
        'warn',
        {
          alphabetize: { order: 'asc' },
          groups: [
            'builtin',
            'external',
            'internal',
            ['parent', 'sibling', 'index']
          ],
          pathGroups: [
            {
              pattern: '{cozy-*,cozy-*/**,twake-*,twake-*/**,@linagora/**}',
              group: 'external',
              position: 'after'
            },
            {
              pattern: '**/*.styles',
              group: 'index',
              position: 'after'
            }
          ],
          distinctGroup: true,
          pathGroupsExcludedImportTypes: [
            '{cozy-*,cozy-*/**,twake-*,twake-*/**,@linagora/**}'
          ],
          'newlines-between': 'always',
          warnOnUnassignedImports: true
        }
      ]
    }
  },
  {
    plugins: { ratchets },
    rules: { 'ratchets/spaced-comment': 'error' }
  },

  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.jest,
        ...globals.node,
        ...globals.es2021
      }
    },
    rules: { 'no-undef': 'error' }
  },

  {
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
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
      'prefer-rest-params': 'error',
      'prefer-spread': 'error',
      'no-restricted-syntax': ['error', ...FORBIDDEN_SYNTAX]
    }
  },

  {
    // Hooks rules (#742). Today's exhaustive-deps violations are frozen in
    // eslint-suppressions.json, which may only shrink (scripts/check-suppressions.mjs).
    files: ['src/**/*.{ts,tsx}'],
    plugins: ['react-hooks'],
    rules: { 'react-hooks/exhaustive-deps': 'error' }
  },

  {
    // Quality gates (D582), a ratchet: today's sites are frozen in
    // eslint-suppressions.json, which may only shrink (scripts/check-suppressions.mjs).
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
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/test/**', '**/*.spec.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [NO_TEST_HELPERS] }]
    }
  },

  {
    files: ['src/ui/**/*.tsx', 'src/app/**/*.tsx'],
    rules: {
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
            SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER,
            TEAMS_JS_ONLY_IN_ITS_ADAPTER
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
          paths: [
            NO_POSTHOG,
            LIVEKIT_ONLY_IN_ITS_ADAPTER,
            TEAMS_JS_ONLY_IN_ITS_ADAPTER
          ],
          patterns: ADAPTERS_IMPORTS.patterns
        }
      ]
    }
  },
  {
    files: ['src/adapters/teams/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            NO_POSTHOG,
            LIVEKIT_ONLY_IN_ITS_ADAPTER,
            SENTRY_ONLY_IN_ITS_ADAPTER,
            SENTRY_FEEDBACK_ONLY_IN_ITS_ADAPTER
          ],
          patterns: ADAPTERS_IMPORTS.patterns
        }
      ]
    }
  },

  {
    files: ['src/ds/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', ...FORBIDDEN_SYNTAX, BARE_HOVER]
    }
  },
  {
    files: [
      'src/ds/skipOffScreen.ts',
      'src/ds/**/*.skipOffScreen.spec.tsx',
      'src/test/skippedOffScreen.ts'
    ],
    rules: { 'no-restricted-syntax': ['error', ...BASE_SYNTAX] }
  },
  {
    files: ['rsbuild.config.ts', 'jest*.config.js', 'rslint.config.mjs'],
    rules: { 'no-restricted-syntax': 'off' }
  },

  {
    files: ['**/*.spec.ts'],
    rules: { 'no-restricted-imports': 'off' }
  },
  {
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
    files: ['src/ds/**/*.spec.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [DS_LAYERS] }] }
  },
  {
    files: ['src/ui/**/*.spec.tsx'],
    rules: { 'no-restricted-imports': 'off' }
  },
  {
    files: ['src/adapters/**/integration/*.ts'],
    rules: { 'no-restricted-imports': 'off' }
  }
]

export default defineConfig(config)
