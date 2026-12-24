import { z } from 'zod'

/** Where the API serves the files it keeps, after its own address: /api/v1/files/public/<folder>/<name>. */
export const FILE_PREFIX = '/files/public/'

const filePath = z
  .string()
  .max(300)
  .regex(/^\/files\/public\/[a-z0-9][a-z0-9_.-]*(\/[a-z0-9][a-z0-9_.-]*)*$/i, 'This is not a file on our server.')
  .refine((path) => !path.includes('..'), 'This is not a file on our server.')

/** A photo: none, a full https link, or the path of a file kept on our server. */
export const imageSchema = z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500), filePath])

/** What the server answers after an upload. */
export const uploadedFileSchema = z.object({ path: filePath })

/** The address a screen can load. A file on our server gets the address of the API in front. */
export const fileUrl = (apiBase: string, image: string) =>
  image.startsWith(FILE_PREFIX) ? apiBase.replace(/\/$/, '') + image : image
