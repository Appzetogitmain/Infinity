import { ApiRequestError } from '@shared/contracts/http'
import { messageOf } from '../../kit/useLoad'

/** Why the server refused, for a page that does not show an error beside each field. */
export const whyOf = (error: unknown) => (error instanceof ApiRequestError && Object.values(error.fieldErrors ?? {}).join(' ')) || messageOf(error)

/** The same for a page that only loads: its error is then the reason, not "Please correct the highlighted fields." */
export const explained = <T>(answer: Promise<T>) =>
  answer.catch((error: unknown) => {
    throw error instanceof ApiRequestError && error.fieldErrors ? new Error(whyOf(error)) : error
  })
