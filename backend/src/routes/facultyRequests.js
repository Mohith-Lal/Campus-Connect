import { Router } from 'express'
import { requireAuth, requireRole } from '../middleware/requireAuth.js'
import { validateBody } from '../middleware/validateBody.js'
import { createFacultyRequestSchema, emptyRequestActionSchema, facultyRequestResponseSchema, suggestionDecisionSchema } from '../validators/facultyRequestSchemas.js'
import { cancelStudentRequest, createFacultyRequest, decideSuggestedTime, getStudentRequest, listFacultyRequests, listNotifications, listStudentRequests, markNotificationRead, respondToFacultyRequest, unreadNotificationCount } from '../controllers/facultyRequestsController.js'
import { getRequestSettings, updateRequestSettings } from '../controllers/facultyRequestsController.js'
import { z } from 'zod'

const router=Router()
router.use(requireAuth)
router.get('/notifications',listNotifications)
router.get('/notifications/unread-count',unreadNotificationCount)
router.put('/notifications/:id/read',markNotificationRead)
const settingsSchema=z.object({daily_limit:z.number().int().min(1).max(30),faculty_cooldown_minutes:z.number().int().min(1).max(1440),pending_limit:z.number().int().min(1).max(20),response_window_minutes:z.number().int().min(1).max(1440)}).strict()
router.get('/settings',requireRole('admin'),getRequestSettings)
router.put('/settings',requireRole('admin'),validateBody(settingsSchema),updateRequestSettings)
router.post('/requests',requireRole('student'),validateBody(createFacultyRequestSchema),createFacultyRequest)
router.get('/requests/mine',requireRole('student'),listStudentRequests)
router.get('/requests/incoming',requireRole('faculty'),listFacultyRequests)
router.get('/requests/:requestId',requireRole('student'),getStudentRequest)
router.put('/requests/:requestId/cancel',requireRole('student'),validateBody(emptyRequestActionSchema),cancelStudentRequest)
router.put('/requests/:requestId/suggested-time',requireRole('student'),validateBody(suggestionDecisionSchema),decideSuggestedTime)
router.put('/requests/:requestId/respond',requireRole('faculty'),validateBody(facultyRequestResponseSchema),respondToFacultyRequest)
export default router
