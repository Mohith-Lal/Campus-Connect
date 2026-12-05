import { Router } from 'express'
import {
  createLocation,
  deleteLocation,
  getLocation,
  listLocationCategories,
  listLocations,
  updateLocation,
} from '../controllers/locationsController.js'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import {
  createLocationSchema,
  updateLocationSchema,
} from '../validators/locationSchemas.js'

const locationsRouter = Router()

locationsRouter.use(requireAuth)
locationsRouter.get('/', listLocations)
locationsRouter.get('/categories', listLocationCategories)
locationsRouter.post('/', requireRole('admin'), validateBody(createLocationSchema), createLocation)
locationsRouter.put('/:id', requireRole('admin'), validateBody(updateLocationSchema), updateLocation)
locationsRouter.delete('/:id', requireRole('admin'), deleteLocation)
locationsRouter.get('/:id', getLocation)

export default locationsRouter
