export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    /** Stable identifier the apps can check, e.g. INVALID_TRANSITION. */
    readonly code: string,
    readonly fieldErrors?: Record<string, string>
  ) {
    super(message)
    this.name = 'ApiError'
  }

  static notFound(what: string) {
    return new ApiError(404, `${what} not found.`, 'NOT_FOUND')
  }

  static conflict(message: string, code: string) {
    return new ApiError(409, message, code)
  }

  static validation(fieldErrors: Record<string, string>) {
    return new ApiError(422, 'Please correct the highlighted fields.', 'VALIDATION_FAILED', fieldErrors)
  }
}
