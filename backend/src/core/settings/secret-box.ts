import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/** AES-256-GCM. The stored form is "iv.tag.data" in base64; `hexKey` is 64 hex characters. */
export function seal(text: string, hexKey: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(hexKey, 'hex'), iv)
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')).join('.')
}

/** Throws when the key is wrong or the stored value was changed. */
export function open(sealed: string, hexKey: string) {
  const [iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(hexKey, 'hex'), iv!, {
    authTagLength: 16,
  })
  decipher.setAuthTag(tag!)
  return Buffer.concat([decipher.update(data!), decipher.final()]).toString('utf8')
}
