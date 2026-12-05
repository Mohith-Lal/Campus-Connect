import { z } from 'zod'

export const aiChatSchema = z.object({
  message: z.string().trim().min(1).max(500),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(1000),
  }).strict()).max(10).optional().default([]),
  at: z.string().datetime({ offset: true }).optional(),
}).strict()
