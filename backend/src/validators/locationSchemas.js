import { z } from 'zod'

const locationFields = {
  name: z.string().trim().min(1),
  category: z.string().trim().min(1),
  description: z.string().nullable().optional(),
  position: z.tuple([z.number().finite(), z.number().finite()]).nullable().optional(),
  facilities: z.array(z.string()).default([]),
}

export const createLocationSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  ...locationFields,
})

export const updateLocationSchema = z.object({
  name: locationFields.name,
  category: locationFields.category,
  description: z.string().nullable(),
  position: z.tuple([z.number().finite(), z.number().finite()]).nullable(),
  facilities: z.array(z.string()),
})
