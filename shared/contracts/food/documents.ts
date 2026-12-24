import { z } from 'zod'

/**
 * The papers a restaurant or a delivery partner gives at sign-up, such as a food licence or a driving licence.
 * The admin decides which papers are asked for, and approves or rejects each one that is sent.
 * A paper is private: its file is only ever given to an admin or to the owner it belongs to.
 */
export const documentOwnerKinds = ['restaurant', 'driver'] as const
export type DocumentOwnerKind = (typeof documentOwnerKinds)[number]

export const documentFileKinds = ['image', 'pdf'] as const
export type DocumentFileKind = (typeof documentFileKinds)[number]

/** A paper that is sent waits as "pending" until an admin answers. Sending it again makes it "pending" again. */
export const documentStatuses = ['pending', 'approved', 'rejected'] as const
export type DocumentStatus = (typeof documentStatuses)[number]

export const DOCUMENT_MAX_MB = 5

/* ---------- The list of papers that are asked for ---------- */

/** What must be sent beside the file. The defaults are for an API from before these could be asked. */
const askedFields = {
  askNumber: z.boolean().default(false),
  /** What the number is called, such as "Licence number". Empty: the name of the document and "number". */
  numberLabel: z.string().trim().max(60).default(''),
  askExpiry: z.boolean().default(false),
}

const typeFields = {
  name: z.string().trim().min(2, 'Enter the name of the document.').max(60),
  /** Shown under the name in the app, such as "Both sides, clearly readable". */
  description: z.string().trim().max(200).default(''),
  /** Without a required paper the application is not complete. */
  isRequired: z.boolean().default(true),
  /** Switched off: no longer asked for. What was already sent stays. */
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  allowedKinds: z
    .array(z.enum(documentFileKinds))
    .min(1, 'Allow a photo, a PDF or both.')
    .transform((kinds) => documentFileKinds.filter((kind) => kinds.includes(kind))),
  ...askedFields,
}

export const documentTypeInputSchema = z.object({ ownerKind: z.enum(documentOwnerKinds), ...typeFields })
export type DocumentTypeInput = z.infer<typeof documentTypeInputSchema>

/** Who a paper is for never changes: papers that were already sent would then belong to the wrong list. */
export const documentTypeUpdateSchema = z.object(typeFields)
export type DocumentTypeUpdate = z.infer<typeof documentTypeUpdateSchema>

export const documentTypeSchema = z.object({
  id: z.uuid(),
  ownerKind: z.enum(documentOwnerKinds),
  name: z.string(),
  description: z.string(),
  isRequired: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  allowedKinds: z.array(z.enum(documentFileKinds)),
  ...askedFields,
})
export type DocumentTypeDto = z.infer<typeof documentTypeSchema>

/** The documents of one list in their new order, the first one first. */
export const documentTypeOrderSchema = z.object({ ownerKind: z.enum(documentOwnerKinds), ids: z.array(z.uuid()).min(1).max(500) })
export type DocumentTypeOrder = z.infer<typeof documentTypeOrderSchema>

export const listDocumentTypesSchema = z.object({ ownerKind: z.enum(documentOwnerKinds).optional() })

/* ---------- A paper that was sent ---------- */

const day = z.iso.date('Enter a date.')

/**
 * The words sent with the file. They arrive as form fields, so an empty box is an empty text.
 * The file itself is in the field "file".
 */
export const uploadDocumentSchema = z.object({
  typeId: z.uuid('Choose a document from the list.'),
  /** The number printed on the paper, such as the licence number. */
  number: z.string().trim().max(40).default(''),
  /** The last day the paper is valid, as "2027-03-31". Empty: it has no end. */
  expiresOn: z.union([z.literal(''), day]).default(''),
})
export type UploadDocument = z.infer<typeof uploadDocumentSchema>

const sentFields = {
  id: z.uuid(),
  /** The name the file had on the sender's phone. Only a label: never part of where it is stored. */
  fileName: z.string(),
  fileKind: z.enum(documentFileKinds),
  number: z.string(),
  expiresOn: day.nullable(),
  status: z.enum(documentStatuses),
  rejectionReason: z.string(),
  uploadedAt: z.iso.datetime(),
}

/** A paper as its owner sees it. */
export const ownDocumentSchema = z.object(sentFields)
export type OwnDocumentDto = z.infer<typeof ownDocumentSchema>

/** One line of the owner's list: what is asked for, and what they sent for it. */
export const requiredDocumentSchema = z.object({
  typeId: z.uuid(),
  name: z.string(),
  description: z.string(),
  isRequired: z.boolean(),
  allowedKinds: z.array(z.enum(documentFileKinds)),
  ...askedFields,
  document: ownDocumentSchema.nullable(),
})
export type RequiredDocumentDto = z.infer<typeof requiredDocumentSchema>

/** A paper as the admin sees it, with whose it is. */
export const documentSchema = z.object({
  ...sentFields,
  typeId: z.uuid(),
  typeName: z.string(),
  ownerKind: z.enum(documentOwnerKinds),
  /** The restaurant's id, or the account id of the delivery partner. */
  ownerId: z.uuid(),
  /** The name of the restaurant or of the delivery partner. */
  ownerName: z.string(),
  ownerPhone: z.string(),
  reviewedBy: z.uuid().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
})
export type DocumentDto = z.infer<typeof documentSchema>

/**
 * Sent beside the admin's answer (`decisionSchema` in ../accounts): the upload they looked at.
 * If the owner has sent the paper again since, the answer is refused instead of landing on a file nobody checked.
 */
export const seenDocumentSchema = z.object({ uploadedAt: z.iso.datetime().optional() })

export const listDocumentsSchema = z.object({
  ownerKind: z.enum(documentOwnerKinds).optional(),
  status: z.enum(documentStatuses).optional(),
  restaurantId: z.uuid().optional(),
  driverId: z.uuid().optional(),
})
export type ListDocuments = z.infer<typeof listDocumentsSchema>
