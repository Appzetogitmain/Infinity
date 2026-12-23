import type { z } from 'zod'
import { ApiError } from './ApiError'

/** Checks request data against a contract and returns it fully typed. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (result.success) return result.data

  const fieldErrors: Record<string, string> = {}
  for (const issue of result.error.issues) {
    fieldErrors[issue.path.join('.') || '_form'] ??= issue.message
  }
  throw ApiError.validation(fieldErrors)
}
