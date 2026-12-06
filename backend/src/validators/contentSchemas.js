import { z } from 'zod'

const announcementCategories = ['academic', 'exam', 'assignment', 'class_update', 'event', 'general']
const eventCategories = ['workshop', 'academic', 'cultural', 'sports', 'other']
const nullableText = (max) => z.string().trim().max(max).nullable().optional()
const isoDateTime = z.string().datetime({ offset: true })

export const announcementQuerySchema = z.object({
  category: z.enum(announcementCategories).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
}).strict()

export const announcementCreateSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(1).max(5000),
  category: z.enum(announcementCategories),
  is_pinned: z.boolean().optional(),
}).strict()

export const announcementUpdateSchema = announcementCreateSchema.partial()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update')

const registrationUrl = z.string().trim().url().refine((value) => {
  const protocol = new URL(value).protocol
  return protocol === 'http:' || protocol === 'https:'
}, 'Registration URL must use http or https').nullable().optional()

const eventFields = {
  title: z.string().trim().min(3).max(120),
  description: nullableText(5000),
  venue: nullableText(200),
  location_id: z.string().trim().min(1).max(120).nullable().optional(),
  starts_at: isoDateTime,
  ends_at: isoDateTime.nullable().optional(),
  category: z.enum(eventCategories),
  organizer: nullableText(120),
  registration_url: registrationUrl,
  is_public: z.boolean().optional(),
}

export const eventQuerySchema = z.object({
  upcoming: z.enum(['true', 'false']).optional(),
  category: z.enum(eventCategories).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
}).strict()

export const eventCreateSchema = z.object(eventFields).strict()
  .refine((event) => !event.ends_at || new Date(event.ends_at) > new Date(event.starts_at), {
    message: 'ends_at must be after starts_at',
    path: ['ends_at'],
  })

export const eventUpdateSchema = z.object({
  ...eventFields,
  status: z.enum(['scheduled', 'cancelled']).optional(),
}).partial().strict()
  .refine((value) => Object.keys(value).length > 0, 'Provide at least one field to update')
  .refine((event) => !event.ends_at || !event.starts_at || new Date(event.ends_at) > new Date(event.starts_at), {
    message: 'ends_at must be after starts_at',
    path: ['ends_at'],
  })

export const publicEventQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).optional().default(10),
}).strict()
