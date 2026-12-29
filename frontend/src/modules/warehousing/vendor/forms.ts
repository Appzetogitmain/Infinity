import type { z } from 'zod'

/** Checks a form with the contract of the API. The error says in words what is missing. */
export function read<T extends z.ZodType>(schema: T, values: unknown): z.infer<T> {
  const result = schema.safeParse(values)
  if (result.success) return result.data
  throw new Error([...new Set(result.error.issues.map(({ message }) => message))].join(' '))
}
