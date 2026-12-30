import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'
import { createConfig } from '../../tooling/eslint-base.mjs'

export default createConfig({ tseslint, reactHooks });
