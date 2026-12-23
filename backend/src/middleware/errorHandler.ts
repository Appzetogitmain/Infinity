import type { ErrorRequestHandler, RequestHandler } from 'express'
import multer from 'multer'
import { logger } from '../config/logger'
import { ApiError } from '../utils/ApiError'

export const notFound: RequestHandler = () => {
  throw ApiError.notFound('Route')
}

function normalise(error: unknown): ApiError | undefined {
  if (error instanceof ApiError) return error
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? 'This file is too large.' : 'This file could not be accepted.'
    return ApiError.validation({ [error.field ?? 'file']: message })
  }
  // Errors raised by Express itself, such as malformed JSON or a body that is too large.
  const status = (error as { status?: unknown } | undefined)?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new ApiError(status, 'The request could not be read.', 'BAD_REQUEST')
  }
  return undefined
}

/** Must be the last middleware. Internal details are logged, never sent to the client. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express needs four arguments
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const known = normalise(error)
  if (!known) logger.error({ err: error, path: req.path }, 'Unhandled error')

  res.status(known?.statusCode ?? 500).json({
    success: false,
    message: known?.message ?? 'Something went wrong. Please try again.',
    code: known?.code ?? 'INTERNAL_ERROR',
    ...(known?.fieldErrors ? { fieldErrors: known.fieldErrors } : {}),
  })
}
