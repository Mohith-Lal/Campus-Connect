import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'
import {
  createConversationSchema,
  messageQuerySchema,
  parsePositiveId,
  sendMessageSchema,
} from '../validators/messageSchemas.js'

const conversationSelect = `
  SELECT c.id, c.student_id, c.faculty_user_id, c.created_at, c.last_message_at,
         CASE WHEN c.student_id = ? THEN faculty_user.name ELSE student.name END AS other_name,
         CASE WHEN c.student_id = ? THEN 'faculty' ELSE 'student' END AS other_role,
         (
           SELECT substr(m.body, 1, 80)
           FROM messages m
           WHERE m.conversation_id = c.id
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 1
         ) AS last_message_preview,
         (
           SELECT COUNT(*)
           FROM messages m
           WHERE m.conversation_id = c.id
             AND m.sender_id <> ?
             AND m.read_at IS NULL
         ) AS unread_count
  FROM conversations c
  JOIN users student ON student.id = c.student_id
  JOIN users faculty_user ON faculty_user.id = c.faculty_user_id
`

const conversationForMember = db.prepare(`
  SELECT id, student_id, faculty_user_id, created_at, last_message_at
  FROM conversations
  WHERE id = ? AND (student_id = ? OR faculty_user_id = ?)
`)

const messageSelect = `
  SELECT id, conversation_id, sender_id, body, created_at, read_at
  FROM messages
`

const sendRateLimitByUser = new Map()
const MESSAGES_PER_WINDOW = 30
const RATE_WINDOW_MS = 60_000

function toConversation(row) {
  return {
    id: row.id,
    student_id: row.student_id,
    faculty_user_id: row.faculty_user_id,
    created_at: row.created_at,
    last_message_at: row.last_message_at,
    other_person: {
      name: row.other_name,
      role: row.other_role,
    },
    last_message_preview: row.last_message_preview,
    unread_count: row.unread_count,
  }
}

function getConversationForUser(conversationId, userId) {
  return db.prepare(`${conversationSelect}
    WHERE c.id = ? AND (c.student_id = ? OR c.faculty_user_id = ?)
  `).get(userId, userId, userId, conversationId, userId, userId)
}

function allowMessageSend(userId) {
  const now = Date.now()
  const recentMessages = (sendRateLimitByUser.get(userId) || [])
    .filter((sentAt) => now - sentAt < RATE_WINDOW_MS)

  if (recentMessages.length >= MESSAGES_PER_WINDOW) {
    sendRateLimitByUser.set(userId, recentMessages)
    return false
  }

  recentMessages.push(now)
  sendRateLimitByUser.set(userId, recentMessages)
  return true
}

export function listConversations(req, res) {
  if (req.user.role === 'admin') {
    res.json([])
    return
  }

  const memberColumn = req.user.role === 'student' ? 'c.student_id' : 'c.faculty_user_id'
  const rows = db.prepare(`${conversationSelect}
    WHERE ${memberColumn} = ?
    ORDER BY COALESCE(c.last_message_at, c.created_at) DESC, c.id DESC
  `).all(req.user.id, req.user.id, req.user.id, req.user.id)
  res.json(rows.map(toConversation))
}

export function createConversation(req, res, next) {
  if (req.user.role !== 'student') {
    next(httpError(403, 'Only students can start conversations'))
    return
  }

  const parsed = createConversationSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid conversation'))
    return
  }

  const faculty = db.prepare(`
    SELECT u.id
    FROM faculty f
    JOIN users u ON u.id = f.user_id
    WHERE f.id = ? AND f.is_active = 1 AND u.role = 'faculty' AND u.is_active = 1
  `).get(parsed.data.facultyId)
  if (!faculty) {
    next(httpError(404, 'Faculty member not found'))
    return
  }

  try {
    const result = db.prepare(`
      INSERT INTO conversations (student_id, faculty_user_id)
      VALUES (?, ?)
      ON CONFLICT(student_id, faculty_user_id) DO NOTHING
    `).run(req.user.id, faculty.id)
    const conversation = getConversationForUser(
      result.changes ? Number(result.lastInsertRowid) : db.prepare(`
        SELECT id FROM conversations WHERE student_id = ? AND faculty_user_id = ?
      `).get(req.user.id, faculty.id).id,
      req.user.id,
    )

    res.status(result.changes ? 201 : 200).json(toConversation(conversation))
  } catch (error) {
    next(error)
  }
}

export function listMessages(req, res, next) {
  const conversationId = parsePositiveId(req.params.conversationId)
  if (!conversationId) {
    next(httpError(404, 'Conversation not found'))
    return
  }
  const query = messageQuerySchema.safeParse(req.query)
  if (!query.success) {
    next(httpError(400, query.error.issues[0]?.message || 'Invalid query parameters'))
    return
  }
  if (!conversationForMember.get(conversationId, req.user.id, req.user.id)) {
    next(httpError(404, 'Conversation not found'))
    return
  }

  const { limit = 50, before } = query.data
  const rows = before === undefined
    ? db.prepare(`${messageSelect}
        WHERE conversation_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `).all(conversationId, limit).reverse()
    : db.prepare(`${messageSelect}
        WHERE conversation_id = ? AND id < ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?
      `).all(conversationId, before, limit).reverse()
  res.json(rows)
}

export function sendMessage(req, res, next) {
  const parsed = sendMessageSchema.safeParse(req.body)
  if (!parsed.success) {
    next(httpError(400, parsed.error.issues[0]?.message || 'Invalid message'))
    return
  }

  const { conversationId, body } = parsed.data
  if (!conversationForMember.get(conversationId, req.user.id, req.user.id)) {
    next(httpError(404, 'Conversation not found'))
    return
  }
  if (!allowMessageSend(req.user.id)) {
    next(httpError(429, 'Message rate limit exceeded. Try again in a minute.'))
    return
  }

  try {
    const transaction = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO messages (conversation_id, sender_id, body)
        VALUES (?, ?, ?)
      `).run(conversationId, req.user.id, body)
      db.prepare(`
        UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?
      `).run(conversationId)
      return db.prepare(`${messageSelect} WHERE id = ?`).get(result.lastInsertRowid)
    })
    res.status(201).json(transaction())
  } catch (error) {
    next(error)
  }
}

export function markConversationRead(req, res, next) {
  const conversationId = parsePositiveId(req.params.id)
  if (!conversationId) {
    next(httpError(404, 'Conversation not found'))
    return
  }
  if (!conversationForMember.get(conversationId, req.user.id, req.user.id)) {
    next(httpError(404, 'Conversation not found'))
    return
  }

  db.prepare(`
    UPDATE messages
    SET read_at = CURRENT_TIMESTAMP
    WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL
  `).run(conversationId, req.user.id)
  res.json({ status: 'ok' })
}

export function markMessageRead(req, res, next) {
  const messageId = parsePositiveId(req.params.id)
  if (!messageId) {
    next(httpError(404, 'Message not found'))
    return
  }

  const message = db.prepare(`
    SELECT m.id, m.conversation_id
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.id = ?
      AND m.sender_id <> ?
      AND (c.student_id = ? OR c.faculty_user_id = ?)
  `).get(messageId, req.user.id, req.user.id, req.user.id)
  if (!message) {
    next(httpError(404, 'Message not found'))
    return
  }

  db.prepare(`
    UPDATE messages SET read_at = CURRENT_TIMESTAMP
    WHERE id = ? AND read_at IS NULL
  `).run(messageId)
  res.json({ status: 'ok' })
}

export function getUnreadMessageCount(req, res) {
  if (req.user.role === 'admin') {
    res.json({ unread_count: 0 })
    return
  }
  const row = db.prepare(`
    SELECT COUNT(*) AS unread_count
    FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.read_at IS NULL
      AND m.sender_id <> ?
      AND (c.student_id = ? OR c.faculty_user_id = ?)
  `).get(req.user.id, req.user.id, req.user.id)
  res.json({ unread_count: row.unread_count })
}
