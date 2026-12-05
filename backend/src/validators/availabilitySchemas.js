import { z } from 'zod'

export const availabilityQuerySchema = z.object({
  at: z.string().datetime({ offset: true }).optional(),
})
