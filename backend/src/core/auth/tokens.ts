import { createHash, randomBytes } from 'node:crypto'
import type { Request } from 'express'

/** Only the hash of a session token is stored, so a copy of the database cannot sign anyone in. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export const newToken = () => randomBytes(32).toString('base64url')
export const tokenOf = (req: Request) => req.headers.authorization?.replace(/^Bearer /, '') ?? ''
