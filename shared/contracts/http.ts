import { z } from 'zod'

/** Every API response uses one of these two shapes. */
export const errorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  code: z.string().optional(),
  fieldErrors: z.record(z.string(), z.string()).optional(),
})
const successSchema = z.object({ success: z.literal(true), data: z.unknown() })
export type ApiErrorBody = z.infer<typeof errorSchema>

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly fieldErrors?: Record<string, string>
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
}

/** The API client used by all apps and panels. Responses are checked against the contract. */
export function createApiClient(baseUrl: string) {
  return async function request<T extends z.ZodType>(
    path: string,
    schema: T,
    { method = 'GET', body, headers = {} }: RequestOptions = {}
  ): Promise<z.infer<T>> {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const json: unknown = await response.json().catch(() => undefined)
    const failure = errorSchema.safeParse(json)
    if (failure.success) {
      const { message, code, fieldErrors } = failure.data
      throw new ApiRequestError(response.status, message, code, fieldErrors)
    }
    const success = successSchema.safeParse(json)
    const result = success.success ? schema.safeParse(success.data.data) : undefined
    if (!result?.success) {
      throw new ApiRequestError(response.status, 'Unexpected response from the server.', 'BAD_RESPONSE')
    }
    return result.data
  }
}
