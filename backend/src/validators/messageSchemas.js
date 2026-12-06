import { z } from 'zod'

const positiveIntegerString = z.string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .refine(Number.isSafeInteger)

export const createConversationSchema = z.object({
  facultyId: z.number().int().positive(),
}).strict()

export const messageQuerySchema = z.object({
  limit: z.string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(200))
    .optional(),
  before: positiveIntegerString.optional(),
}).strict()

export const sendMessageSchema = z.object({
  conversationId: z.number().int().positive(),
  body: z.string().trim().min(1).max(1000),
}).strict()

export const emptyMessageActionSchema = z.object({}).strict().optional()

export function parsePositiveId(value) {
  const result = positiveIntegerString.safeParse(value)
  return result.success ? result.data : null
}
