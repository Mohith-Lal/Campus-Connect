import { useCallback, useEffect, useState } from 'react'
import { Pin, Plus, Pencil, Trash2 } from 'lucide-react'
import { apiRequest } from '../api/client.js'
import { relativeTimeInIndia } from '../lib/dateTime.js'
import Modal from '../components/Modal.jsx'

const categories = [
  ['all', 'All'], ['academic', 'Academic'], ['exam', 'Exam'],
  ['assignment', 'Assignment'], ['class_update', 'Class update'],
  ['event', 'Event'], ['general', 'General'],
]

function canManage(user, announcement) {
  return user.role === 'admin' || (user.role === 'faculty' && announcement.created_by === user.id)
}

function AnnouncementForm({ announcement, user, onClose, onSaved }) {
  const [title, setTitle] = useState(announcement?.title || '')
  const [body, setBody] = useState(announcement?.body || '')
  const [category, setCategory] = useState(announcement?.category || 'general')
  const [pinned, setPinned] = useState(Boolean(announcement?.is_pinned))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    const payload = { title: title.trim(), body: body.trim(), category }
    if (user.role === 'admin') payload.is_pinned = pinned
    try {
      const result = await apiRequest(
        announcement ? `/announcements/${announcement.id}` : '/announcements',
        { method: announcement ? 'PUT' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) },
      )
      onSaved(result)
    } catch (requestError) {
      setError(requestError.message || 'Announcement could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={() => !saving && onClose()} title={announcement ? 'Edit announcement' : 'New announcement'}>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block text-xs font-semibold text-muted">Title
          <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3.5 text-sm text-primary outline-none placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={120} minLength={3} onChange={(event) => setTitle(event.target.value)} required value={title} />
        </label>
        <label className="block text-xs font-semibold text-muted">Category
          <select className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary focus:border-brand-accent focus:ring-4 focus:ring-brand/20" onChange={(event) => setCategory(event.target.value)} value={category}>
            {categories.slice(1).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-muted">Announcement
          <textarea className="mt-1.5 min-h-36 w-full resize-y rounded-xl border border-line bg-elevated px-3.5 py-3 text-sm text-primary outline-none placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={5000} onChange={(event) => setBody(event.target.value)} required value={body} />
          <span className="mt-1 block text-right text-[10px] font-normal text-faint">{body.length}/5000</span>
        </label>
        {user.role === 'admin' && (
          <label className="flex items-center gap-2 text-xs font-medium text-muted">
            <input checked={pinned} className="accent-brand" onChange={(event) => setPinned(event.target.checked)} type="checkbox" /> Pin this announcement
          </label>
        )}
        {error && <p className="rounded-xl bg-status-unavailable/10 px-3 py-2 text-xs text-status-unavailable" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-muted hover:bg-elevated" disabled={saving} onClick={onClose} type="button">Cancel</button>
          <button className="rounded-xl bg-brand-fill px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60" disabled={saving} type="submit">{saving ? 'Saving…' : announcement ? 'Save changes' : 'Publish announcement'}</button>
        </div>
      </form>
    </Modal>
  )
}

function AnnouncementCard({ announcement, expanded, onToggle, canEdit, onEdit, onDelete }) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-brand-accent/30 bg-brand-accent/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-brand">{announcement.category.replace('_', ' ')}</span>
            {announcement.is_pinned && <span className="inline-flex items-center gap-1 rounded-full bg-status-warn/10 px-2.5 py-1 text-[9px] font-semibold text-status-warn"><Pin aria-hidden="true" size={11} />Pinned</span>}
          </div>
          <h2 className="font-display text-lg font-bold tracking-tight text-primary">{announcement.title}</h2>
        </div>
        {canEdit && <div className="flex shrink-0 gap-1">
          <button aria-label={`Edit ${announcement.title}`} className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-brand" onClick={onEdit} type="button"><Pencil aria-hidden="true" size={15} /></button>
          <button aria-label={`Delete ${announcement.title}`} className="rounded-lg p-2 text-muted hover:bg-status-unavailable/10 hover:text-status-unavailable" onClick={onDelete} type="button"><Trash2 aria-hidden="true" size={15} /></button>
        </div>}
      </div>
      <p className={`mt-3 whitespace-pre-wrap text-sm leading-6 text-muted ${expanded ? '' : 'line-clamp-3'}`}>{announcement.body}</p>
      {announcement.body.length > 180 && <button aria-expanded={expanded} className="mt-2 text-xs font-semibold text-brand hover:text-brand-hover" onClick={onToggle} type="button">{expanded ? 'Show less' : 'Read more'}</button>}
      <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-4 text-[11px] text-faint">
        <span className="font-semibold text-muted">{announcement.author_name}</span>
        <span className="capitalize">{announcement.author_role}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={announcement.created_at}>{relativeTimeInIndia(announcement.created_at)}</time>
      </div>
    </article>
  )
}

function Announcements({ user }) {
  const [category, setCategory] = useState('all')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [expandedId, setExpandedId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [toast, setToast] = useState('')
  const canPublish = user.role === 'faculty' || user.role === 'admin'

  const load = useCallback(async () => {
    try {
      const filter = category === 'all' ? '' : `&category=${category}`
      const result = await apiRequest(`/announcements?limit=100${filter}`)
      setItems(result)
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Announcements could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [category])

  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    return () => window.clearTimeout(timer)
  }, [load, retry])

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  const refresh = () => {
    setLoading(true)
    setError('')
    setRetry((value) => value + 1)
  }

  const handleSaved = () => {
    setEditing(null)
    setToast('Announcement saved.')
    refresh()
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await apiRequest(`/announcements/${deleting.id}`, { method: 'DELETE' })
      setDeleting(null)
      setToast('Announcement deleted.')
      refresh()
    } catch (requestError) {
      setError(requestError.message || 'Announcement could not be deleted.')
      setDeleting(null)
    }
  }

  return (
    <section className="page-enter">
      <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">CAMPUS NOTICES</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-primary">Announcements</h1>
          <p className="mt-2 text-sm text-muted">The latest academic updates and campus notices.</p>
        </div>
        {canPublish && <button className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-brand-fill px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover sm:self-auto" onClick={() => setEditing({})} type="button"><Plus aria-hidden="true" size={15} />New announcement</button>}
      </header>

      <nav aria-label="Filter announcements by category" className="mb-5 flex flex-wrap gap-2">
        {categories.map(([value, label]) => <button aria-pressed={category === value} className={`rounded-full border px-3 py-1.5 text-[10px] font-semibold transition ${category === value ? 'border-brand-accent bg-brand-accent/10 text-brand' : 'border-line bg-surface text-muted hover:border-brand-accent'}`} key={value} onClick={() => setCategory(value)} type="button">{label}</button>)}
      </nav>

      {toast && <p className="mb-4 rounded-xl bg-status-available/10 px-4 py-3 text-xs font-semibold text-status-available" role="status">{toast}</p>}
      {error && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-status-unavailable/10 px-4 py-3 text-xs text-status-unavailable" role="alert"><span>{error}</span><button className="rounded-lg border border-status-unavailable/35 bg-surface px-3 py-1.5 font-semibold" onClick={refresh} type="button">Retry</button></div>}
      {loading && <div aria-label="Loading announcements" className="grid gap-4 md:grid-cols-2">{[1, 2, 3].map((key) => <div className="skeleton-shimmer h-44 rounded-2xl" key={key} />)}</div>}
      {!loading && !error && items.length === 0 && <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center"><h2 className="font-display text-lg font-bold text-primary">No announcements yet</h2><p className="mt-2 text-sm text-muted">New campus notices will appear here.</p></div>}
      {!loading && !error && items.length > 0 && <div className="grid gap-4 md:grid-cols-2">{items.map((announcement) => <AnnouncementCard announcement={announcement} canEdit={canManage(user, announcement)} expanded={expandedId === announcement.id} key={announcement.id} onDelete={() => setDeleting(announcement)} onEdit={() => setEditing(announcement)} onToggle={() => setExpandedId((id) => id === announcement.id ? null : announcement.id)} />)}</div>}

      {editing && <AnnouncementForm announcement={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={handleSaved} user={user} />}
      {deleting && <Modal onClose={() => setDeleting(null)} size="max-w-md" title="Delete announcement?"><p className="text-sm leading-6 text-muted">Delete “{deleting.title}”? This announcement will be removed from the list.</p><div className="mt-5 flex justify-end gap-2"><button className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-muted hover:bg-elevated" onClick={() => setDeleting(null)} type="button">Keep it</button><button className="rounded-xl bg-status-unavailable px-4 py-2.5 text-xs font-semibold text-white" onClick={handleDelete} type="button">Delete</button></div></Modal>}
    </section>
  )
}

export default Announcements
