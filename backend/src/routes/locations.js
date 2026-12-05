import { Router } from 'express'
import {
  getLocation,
  listLocationCategories,
  listLocations,
} from '../controllers/locationsController.js'

const locationsRouter = Router()

locationsRouter.get('/', listLocations)
locationsRouter.get('/categories', listLocationCategories)
locationsRouter.get('/:id', getLocation)

export default locationsRouter
