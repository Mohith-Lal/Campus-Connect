import { z } from 'zod'

const createFields = {
  name: z.string().trim().min(1),
  designation: z.string().trim().nullable().optional().default(null),
  department: z.string().trim().min(1).optional().default('Computer Science'),
  subjects: z.array(z.string().trim().min(1)).default([]),
  staff_room: z.string().trim().nullable().optional().default(null),
  phone: z.string().trim().nullable().optional().default(null),
  photo_url: z.string().trim().nullable().optional().default(null),
  official_email: z.string().trim().email().nullable().optional().default(null),
  profile_url: z.string().trim().url().nullable().optional().default(null),
  verification_status: z.enum(['verified', 'needs_verification', 'missing_photo']).optional().default('needs_verification'),
}

export const createFacultySchema = z.object({
  user_id: z.number().int().positive().nullable().optional().default(null),
  ...createFields,
})

export const updateFacultySchema = z.object({
  name: createFields.name,
  designation: z.string().trim().nullable(),
  department: createFields.department,
  subjects: createFields.subjects,
  staff_room: z.string().trim().nullable(),
  phone: z.string().trim().nullable(),
  photo_url: z.string().trim().nullable(),
  official_email: createFields.official_email,
  profile_url: createFields.profile_url,
  verification_status: createFields.verification_status,
  user_id: z.number().int().positive().nullable().optional(),
})
