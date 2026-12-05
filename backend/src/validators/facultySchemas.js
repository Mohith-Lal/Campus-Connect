import { z } from 'zod'

const createFields = {
  name: z.string().trim().min(1),
  designation: z.string().trim().nullable().optional().default(null),
  department: z.string().trim().min(1).optional().default('Computer Science'),
  subjects: z.array(z.string().trim().min(1)).default([]),
  staff_room: z.string().trim().nullable().optional().default(null),
  phone: z.string().trim().nullable().optional().default(null),
  photo_url: z.string().trim().nullable().optional().default(null),
}

export const createFacultySchema = z.object({
  user_id: z.number().int().positive(),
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
})
