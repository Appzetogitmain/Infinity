import { readFileSync } from 'node:fs'

const modules = JSON.parse(
  readFileSync(new URL('../shared/contracts/modules.json', import.meta.url), 'utf8')
).map((m) => m.id)

const names = (list) => list.map((n) => n.replace(/[^\w-]/g, '')).join('|')
const restrict = (regex, message) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex, message }] }],
})

/**
 * Rules shared by all projects. The boundary rules enforce docs/TEAM_RULES.md:
 * a module may not import another module, and shared code may not import modules.
 */
export function createConfig({ tseslint, reactHooks }) {
  return tseslint.config(
    {
      ignores: ['**/node_modules/**', 'dist/**', 'build/**', 'android/**', 'ios/**', 'src/generated/**', '*.config.*'],
    },
    ...tseslint.configs.recommended,
    ...(reactHooks ? [reactHooks.configs.flat.recommended] : []),
    ...['_template', ...modules].map((id) => ({
      files: [`src/modules/${id}/**/*.{ts,tsx}`],
      rules: restrict(
        `^(@/modules/|(\\.\\./)+(modules/)?|@contracts/)(${names(['_template', ...modules].filter((m) => m !== id))})(/|$)`,
        'A module must not import another module. Use core/ or ask the head.'
      ),
    })),
    {
      files: ['src/core/**/*.ts', 'src/integrations/**/*.ts', 'src/middleware/**/*.ts', 'src/utils/**/*.ts'],
      rules: restrict('(^|/)modules/', 'Shared code must not depend on a business module.'),
    }
  )
}
