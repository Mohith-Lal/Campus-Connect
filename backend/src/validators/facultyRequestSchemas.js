import { z } from 'zod'

const futureDateTime = z.string().datetime({ offset: true }).refine((value) => new Date(value) > new Date(), 'Requested time must be in the future')
export const createFacultyRequestSchema = z.object({
  faculty_id: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
  request_type: z.enum(['normal', 'urgent']),
  requested_mode: z.enum(['asap', 'preferred']),
  requested_at: futureDateTime.optional(),
  additional_message: z.string().trim().max(1000).optional().default(''),
}).strict().refine((value) => value.requested_mode !== 'preferred' || Boolean(value.requested_at), { message: 'Choose a preferred date and time', path: ['requested_at'] })

export const facultyRequestResponseSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accepted'), meeting_at: futureDateTime.optional(), message: z.string().trim().max(500).optional().default('') }).strict(),
  z.object({ action: z.literal('rejected'), message: z.string().trim().max(500).optional().default('') }).strict(),
  z.object({ action: z.literal('alternative_time_suggested'), meeting_at: futureDateTime, message: z.string().trim().max(500).optional().default('') }).strict(),
])
export const suggestionDecisionSchema = z.object({ decision: z.enum(['confirmed', 'declined']) }).strict()
export const emptyRequestActionSchema = z.object({}).strict().optional()
