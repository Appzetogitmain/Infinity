import { ApiRequestError } from '@shared/contracts/http'
import { messageOf } from '../../kit/useLoad'

/** Why the server refused, for a page that does not show an error beside each field. */
export const whyOf = (error: unknown) => (error instanceof ApiRequestError && Object.values(error.fieldErrors ?? {}).join(' ')) || messageOf(error)
