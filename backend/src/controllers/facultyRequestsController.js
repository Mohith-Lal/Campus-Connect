import { randomUUID } from 'node:crypto'
import db from '../config/db.js'
import { httpError } from '../utils/httpError.js'

const pendingStatuses = "('pending','alternative_time_suggested')"
const listOwn = db.prepare(`SELECT r.*, f.name AS faculty_name, u.name AS student_name, u.roll_no AS student_identifier FROM faculty_availability_requests r JOIN faculty f ON f.id=r.faculty_id JOIN users u ON u.id=r.student_id WHERE r.student_id=? ORDER BY r.created_at DESC`)
const listIncoming = db.prepare(`SELECT r.*, f.name AS faculty_name, u.name AS student_name, u.roll_no AS student_identifier FROM faculty_availability_requests r JOIN faculty f ON f.id=r.faculty_id JOIN users u ON u.id=r.student_id WHERE f.user_id=? ORDER BY r.created_at DESC`)
const getRequest = db.prepare(`SELECT r.*, f.name AS faculty_name, f.user_id AS faculty_user_id, u.name AS student_name, u.roll_no AS student_identifier FROM faculty_availability_requests r JOIN faculty f ON f.id=r.faculty_id JOIN users u ON u.id=r.student_id WHERE r.id=?`)
const notify = db.prepare('INSERT INTO notifications (user_id,kind,title,body,request_id,created_at) VALUES (?,?,?,?,?,?)')
const responseInsert = db.prepare('INSERT INTO faculty_request_responses (request_id,responder_id,action,message,meeting_at,created_at) VALUES (?,?,?,?,?,?)')

function expirePending(nowIso) {
  db.prepare(`UPDATE faculty_availability_requests SET status='expired' WHERE status IN ('pending','alternative_time_suggested') AND expires_at<=?`).run(nowIso)
}
function insertNotification(userId, kind, title, body, requestId, nowIso) {
  notify.run(userId, kind, title, body, requestId, nowIso)
}
function outputRequest(row) {
  if (!row) return null
  return { ...row, responses: db.prepare(`SELECT action,message,meeting_at,created_at FROM faculty_request_responses WHERE request_id=? ORDER BY id`).all(row.id) }
}

export function createFacultyRequest(req, res, next) {
  try {
    const body = req.body
    const result = db.transaction(() => {
      const now = new Date()
      const nowIso = now.toISOString()
      expirePending(nowIso)
      const faculty = db.prepare(`SELECT id,user_id,name FROM faculty WHERE id=? AND is_active=1`).get(body.faculty_id)
      if (!faculty || !faculty.user_id) throw httpError(409, 'Availability requests are unavailable until this faculty profile is linked to an account')
      const limits = db.prepare('SELECT * FROM faculty_request_settings WHERE id=1').get()
      const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit' }).format(now)
      const localDayStart = new Date(`${indiaDate}T00:00:00+05:30`).toISOString()
      const nextIndiaDate = new Date(`${indiaDate}T00:00:00.000Z`)
      nextIndiaDate.setUTCDate(nextIndiaDate.getUTCDate()+1)
      const localDayEnd = new Date(`${nextIndiaDate.toISOString().slice(0,10)}T00:00:00+05:30`).toISOString()
      const daily = db.prepare(`SELECT count(*) AS count FROM faculty_availability_requests WHERE student_id=? AND created_at>=? AND created_at<?`).get(req.user.id, localDayStart, localDayEnd).count
      if (daily >= limits.daily_limit) throw httpError(429, `Daily request limit reached (${limits.daily_limit} per Asia/Kolkata day)`)
      const cooldown = new Date(now.getTime() - limits.faculty_cooldown_minutes * 60000).toISOString()
      if (db.prepare('SELECT 1 FROM faculty_availability_requests WHERE student_id=? AND faculty_id=? AND created_at>=?').get(req.user.id, faculty.id, cooldown)) throw httpError(429, `Wait ${limits.faculty_cooldown_minutes} minutes before requesting this faculty member again`)
      const pending = db.prepare(`SELECT count(*) AS count FROM faculty_availability_requests WHERE student_id=? AND status IN ${pendingStatuses}`).get(req.user.id).count
      if (pending >= limits.pending_limit) throw httpError(429, `You can have at most ${limits.pending_limit} pending requests`)
      const expires = new Date(now.getTime() + limits.response_window_minutes * 60000).toISOString()
      const publicId = `FAR-${randomUUID().slice(0,8).toUpperCase()}`
      const inserted = db.prepare(`INSERT INTO faculty_availability_requests (public_id,student_id,faculty_id,reason,request_type,requested_mode,requested_at,additional_message,status,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?, 'pending',?,?)`).run(publicId, req.user.id, faculty.id, body.reason, body.request_type, body.requested_mode, body.requested_at ? new Date(body.requested_at).toISOString() : null, body.additional_message, nowIso, expires)
      const id = Number(inserted.lastInsertRowid)
      insertNotification(faculty.user_id, 'faculty_request', 'New faculty availability request', `${req.user.name} · ${body.request_type.toUpperCase()} · ${body.reason}`, id, nowIso)
      return getRequest.get(id)
    })()
    res.status(201).json(outputRequest(result))
  } catch (error) { next(error) }
}

export function listStudentRequests(req,res,next) { try { const now=new Date().toISOString(); expirePending(now); res.json(listOwn.all(req.user.id).map(outputRequest)) } catch(e){next(e)} }
export function getStudentRequest(req,res,next) {
  const row=db.prepare('SELECT id FROM faculty_availability_requests WHERE public_id=? AND student_id=?').get(req.params.requestId,req.user.id)
  if (!row) return next(httpError(404,'Request not found'))
  res.json(outputRequest(getRequest.get(row.id)))
}
export function cancelStudentRequest(req,res,next) {
  try { const now=new Date().toISOString(); const changed=db.prepare(`UPDATE faculty_availability_requests SET status='cancelled' WHERE public_id=? AND student_id=? AND status='pending' AND expires_at>?`).run(req.params.requestId,req.user.id,now)
    if(!changed.changes) return next(httpError(409,'Only a pending request can be cancelled'))
    const row=db.prepare('SELECT * FROM faculty_availability_requests WHERE public_id=?').get(req.params.requestId)
    responseInsert.run(row.id,req.user.id,'cancelled','',null,now)
    const faculty=db.prepare('SELECT user_id,name FROM faculty WHERE id=?').get(row.faculty_id)
    insertNotification(faculty.user_id,'request_cancelled','Request cancelled',`${req.user.name} cancelled availability request ${row.public_id}.`,row.id,now)
    res.json(outputRequest(getRequest.get(row.id)))
  } catch(e){next(e)}
}
export function listFacultyRequests(req,res,next) { try { const now=new Date().toISOString(); expirePending(now); const faculty=db.prepare('SELECT id FROM faculty WHERE user_id=? AND is_active=1').get(req.user.id); if(!faculty)return next(httpError(404,'Faculty profile not found')); res.json(listIncoming.all(req.user.id).map(outputRequest)) } catch(e){next(e)} }
export function respondToFacultyRequest(req,res,next) {
  try {
    const result=db.transaction(()=>{
      const row=db.prepare(`SELECT r.*,f.user_id AS faculty_user_id FROM faculty_availability_requests r JOIN faculty f ON f.id=r.faculty_id WHERE r.public_id=?`).get(req.params.requestId)
      if(!row || row.faculty_user_id!==req.user.id) throw httpError(404,'Request not found')
      const now=new Date().toISOString(); expirePending(now)
      const fresh=db.prepare('SELECT * FROM faculty_availability_requests WHERE id=?').get(row.id)
      if(fresh.status!=='pending') throw httpError(409,'This request is no longer pending')
      const {action,message,meeting_at: meetingAt}=req.body
      const status=action==='accepted'?'accepted':action==='rejected'?'rejected':'alternative_time_suggested'
      const meeting=status==='accepted' ? (meetingAt ? new Date(meetingAt).toISOString() : (fresh.requested_at || now)) : null
      const suggested=status==='alternative_time_suggested' ? new Date(meetingAt).toISOString() : null
      db.prepare('UPDATE faculty_availability_requests SET status=?,response_message=?,meeting_at=?,suggested_at=?,responded_at=? WHERE id=?').run(status,message,meeting,suggested,now,row.id)
      responseInsert.run(row.id,req.user.id,action,message,meeting||suggested,now)
      const title=status==='accepted'?'Request accepted':status==='rejected'?'Request declined':'Alternative time suggested'
      const when=meeting||suggested
      insertNotification(fresh.student_id,'faculty_response',title,`${req.user.name}: ${message || title}${when ? ` · ${when}`:''}`,row.id,now)
      return getRequest.get(row.id)
    })()
    res.json(outputRequest(result))
  } catch(e){next(e)}
}
export function decideSuggestedTime(req,res,next) {
 try { const row=db.prepare('SELECT * FROM faculty_availability_requests WHERE public_id=? AND student_id=?').get(req.params.requestId,req.user.id); if(!row)return next(httpError(404,'Request not found')); if(row.status!=='alternative_time_suggested')return next(httpError(409,'No suggested time is awaiting a response')); const now=new Date().toISOString(); const status=req.body.decision==='confirmed'?'accepted':'rejected'; db.prepare('UPDATE faculty_availability_requests SET status=?, meeting_at=?, suggested_decision=?, responded_at=? WHERE id=?').run(status,status==='accepted'?row.suggested_at:null,req.body.decision,now,row.id); responseInsert.run(row.id,req.user.id,`suggestion_${req.body.decision}`,'',status==='accepted'?row.suggested_at:null,now); const faculty=db.prepare('SELECT user_id,name FROM faculty WHERE id=?').get(row.faculty_id); insertNotification(faculty.user_id,'suggestion_decision',`Suggested time ${req.body.decision}`,`${req.user.name} ${req.body.decision} the suggested meeting time.`,row.id,now); res.json(outputRequest(getRequest.get(row.id))) }catch(e){next(e)}
}
export function listNotifications(req,res) { res.json(db.prepare('SELECT id,kind,title,body,request_id,created_at,read_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(req.user.id)) }
export function unreadNotificationCount(req,res) { res.json({unread_count:db.prepare('SELECT count(*) AS count FROM notifications WHERE user_id=? AND read_at IS NULL').get(req.user.id).count}) }
export function markNotificationRead(req,res,next) { const changed=db.prepare('UPDATE notifications SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL').run(new Date().toISOString(),Number(req.params.id),req.user.id); if(!changed.changes)return next(httpError(404,'Notification not found')); res.json({status:'ok'}) }
export function getRequestSettings(req,res) { res.json(db.prepare('SELECT daily_limit,faculty_cooldown_minutes,pending_limit,response_window_minutes FROM faculty_request_settings WHERE id=1').get()) }
export function updateRequestSettings(req,res) { db.prepare('UPDATE faculty_request_settings SET daily_limit=?,faculty_cooldown_minutes=?,pending_limit=?,response_window_minutes=? WHERE id=1').run(req.body.daily_limit,req.body.faculty_cooldown_minutes,req.body.pending_limit,req.body.response_window_minutes); res.json(db.prepare('SELECT daily_limit,faculty_cooldown_minutes,pending_limit,response_window_minutes FROM faculty_request_settings WHERE id=1').get()) }
