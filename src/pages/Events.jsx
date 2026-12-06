import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, Bookmark, CalendarDays, Clock3, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { apiRequest } from '../api/client.js'
import { formatIndiaEventDate, formatIndiaTime, indiaDatetimeLocal, indiaLocalInputToIso, relativeTimeInIndia } from '../lib/dateTime.js'
import Modal from '../components/Modal.jsx'

const eventCategories = [
  ['workshop', 'Workshop'], ['academic', 'Academic'], ['cultural', 'Cultural'], ['sports', 'Sports'], ['other', 'Other'],
]

function canManage(user, event) {
  return user.role === 'admin' || (user.role === 'faculty' && event.created_by === user.id)
}

function EventForm({ event, onClose, onSaved, onCancelled }) {
  const [title, setTitle] = useState(event?.title || '')
  const [description, setDescription] = useState(event?.description || '')
  const [venue, setVenue] = useState(event?.venue || '')
  const [locationId, setLocationId] = useState(event?.location_id || '')
  const [category, setCategory] = useState(event?.category || 'workshop')
  const [organizer, setOrganizer] = useState(event?.organizer || '')
  const [registrationUrl, setRegistrationUrl] = useState(event?.registration_url || '')
  const [isPublic, setIsPublic] = useState(event?.is_public === true)
  const [publicVisibilityTouched, setPublicVisibilityTouched] = useState(false)
  const [startsAt, setStartsAt] = useState(event ? indiaDatetimeLocal(event.starts_at) : '')
  const [endsAt, setEndsAt] = useState(event?.ends_at ? indiaDatetimeLocal(event.ends_at) : '')
  const [locations, setLocations] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      apiRequest('/locations')
        .then((result) => setLocations(Array.isArray(result) ? result : []))
        .catch(() => setLocations([]))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const submit = async (submitEvent) => {
    submitEvent.preventDefault()
    setError('')
    const startIso = indiaLocalInputToIso(startsAt)
    const endIso = indiaLocalInputToIso(endsAt)
    if (endIso && new Date(endIso) <= new Date(startIso)) {
      setError('The end time must be after the start time.')
      return
    }
    setSaving(true)
    const payload = {
      title: title.trim(),
      description: description.trim() || null,
      venue: venue.trim() || null,
      location_id: locationId || null,
      starts_at: startIso,
      ends_at: endIso,
      category,
      organizer: organizer.trim() || null,
      registration_url: registrationUrl.trim() || null,
    }
    if (!event || event.is_public !== undefined || publicVisibilityTouched) payload.is_public = isPublic
    try {
      const result = await apiRequest(event ? `/events/${event.id}` : '/events', {
        method: event ? 'PUT' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      onSaved(result)
    } catch (requestError) {
      setError(requestError.message || 'Event could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const cancelEvent = async () => {
    if (!event) return
    setSaving(true)
    setError('')
    try {
      const result = await apiRequest(`/events/${event.id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      })
      onCancelled(result)
    } catch (requestError) {
      setError(requestError.message || 'Event could not be cancelled.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={() => !saving && onClose()} size="max-w-2xl" title={event ? 'Edit event' : 'New event'}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-muted sm:col-span-2">Title
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3.5 text-sm text-primary outline-none placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={120} minLength={3} onChange={(inputEvent) => setTitle(inputEvent.target.value)} required value={title} />
          </label>
          <label className="block text-xs font-semibold text-muted">Category
            <select className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary focus:border-brand-accent focus:ring-4 focus:ring-brand/20" onChange={(inputEvent) => setCategory(inputEvent.target.value)} value={category}>{eventCategories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="block text-xs font-semibold text-muted">Organizer
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={120} onChange={(inputEvent) => setOrganizer(inputEvent.target.value)} value={organizer} />
          </label>
          <label className="block text-xs font-semibold text-muted">Starts at (India time)
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary focus:border-brand-accent focus:ring-4 focus:ring-brand/20" onChange={(inputEvent) => setStartsAt(inputEvent.target.value)} required type="datetime-local" value={startsAt} />
          </label>
          <label className="block text-xs font-semibold text-muted">Ends at (optional)
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary focus:border-brand-accent focus:ring-4 focus:ring-brand/20" onChange={(inputEvent) => setEndsAt(inputEvent.target.value)} type="datetime-local" value={endsAt} />
          </label>
          <label className="block text-xs font-semibold text-muted">Venue
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={200} onChange={(inputEvent) => setVenue(inputEvent.target.value)} value={venue} />
          </label>
          <label className="block text-xs font-semibold text-muted">Map location (optional)
            <select className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3 text-sm text-primary focus:border-brand-accent focus:ring-4 focus:ring-brand/20" onChange={(inputEvent) => setLocationId(inputEvent.target.value)} value={locationId}><option value="">No map location</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select>
          </label>
          <label className="block text-xs font-semibold text-muted sm:col-span-2">Description
            <textarea className="mt-1.5 min-h-24 w-full resize-y rounded-xl border border-line bg-elevated px-3.5 py-3 text-sm text-primary placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={5000} onChange={(inputEvent) => setDescription(inputEvent.target.value)} value={description} />
          </label>
          <label className="block text-xs font-semibold text-muted sm:col-span-2">Registration URL (optional)
            <input className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3.5 text-sm text-primary placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand/20" maxLength={2048} onChange={(inputEvent) => setRegistrationUrl(inputEvent.target.value)} placeholder="https://" type="url" value={registrationUrl} />
          </label>
          <div className="rounded-xl border border-line bg-elevated/60 p-3.5 sm:col-span-2">
            <label className="flex min-h-10 cursor-pointer items-center gap-3 text-xs font-semibold text-primary">
              <input
                checked={isPublic}
                className="h-4 w-4 rounded border-line accent-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
                onChange={(inputEvent) => { setIsPublic(inputEvent.target.checked); setPublicVisibilityTouched(true); }}
                type="checkbox"
              />
              Visible to visitors (public event)
            </label>
            <p className="ml-7 text-[11px] leading-5 text-muted">Public events appear on the visitor Home and Events pages. Do not include private details.</p>
            {event && event.is_public === undefined && <p className="ml-7 mt-1 text-[10px] leading-4 text-faint">The events API doesn't return the current visibility value. Leave unchanged unless you want this checkbox to override it.</p>}
          </div>
        </div>
        {error && <p className="rounded-xl bg-status-unavailable/10 px-3 py-2 text-xs text-status-unavailable" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4">
          <span>{event?.status === 'scheduled' && <button className="rounded-xl border border-status-unavailable/35 px-4 py-2.5 text-xs font-semibold text-status-unavailable hover:bg-status-unavailable/10" disabled={saving} onClick={cancelEvent} type="button">Cancel event</button>}</span>
          <div className="flex justify-end gap-2">
            <button className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-muted hover:bg-elevated" disabled={saving} onClick={onClose} type="button">Close</button>
            <button className="rounded-xl bg-brand-fill px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60" disabled={saving} type="submit">{saving ? 'Saving…' : event ? 'Save changes' : 'Create event'}</button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

function EventCard({ event, canEdit, onEdit, onDelete, onBookmark, onShowMap, bookmarkSaving, visitor = false }) {
  const date = formatIndiaEventDate(event.starts_at)
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent sm:flex-row sm:p-5">
      <div className="flex h-[70px] w-[72px] shrink-0 flex-row items-center justify-center gap-2 rounded-xl border border-brand-accent/20 bg-brand-accent/10 text-brand sm:h-[76px] sm:w-[68px] sm:flex-col sm:gap-0">
        <span className="font-display text-2xl font-bold leading-none">{date.day}</span><span className="text-[9px] font-bold tracking-wider">{date.month}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-brand-accent/30 bg-brand-accent/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-brand">{event.category}</span>
          {event.is_public === true && <span className="rounded-full border border-status-available/30 bg-status-available/10 px-2.5 py-1 text-[9px] font-bold text-status-available">Public</span>}
          {event.status === 'cancelled' && <span className="rounded-full bg-status-unavailable/10 px-2.5 py-1 text-[9px] font-bold text-status-unavailable">Cancelled</span>}
        </div>
        <h2 className="font-display text-base font-bold text-primary">{event.title}</h2>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5"><Clock3 aria-hidden="true" size={13} />{formatIndiaTime(event.starts_at)}{event.ends_at ? ` – ${formatIndiaTime(event.ends_at)}` : ''}</span>
          {event.venue && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" size={13} />{event.venue}</span>}
        </div>
        {(event.description || event.organizer) && <p className="mt-3 text-xs leading-5 text-muted">{event.description}{event.organizer ? `${event.description ? ' · ' : ''}Organized by ${event.organizer}` : ''}</p>}
        {!visitor && <p className="mt-2 text-[10px] text-faint">Posted by {event.creator_name} · {relativeTimeInIndia(event.created_at)}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!visitor && <button aria-label={event.is_bookmarked ? `Remove ${event.title} from saved events` : `Save ${event.title}`} aria-pressed={event.is_bookmarked} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-[11px] font-semibold transition ${event.is_bookmarked ? 'border-brand-accent/35 bg-brand-accent/10 text-brand' : 'border-line text-muted hover:bg-elevated'}`} disabled={bookmarkSaving} onClick={() => onBookmark(event)} type="button"><Bookmark aria-hidden="true" fill={event.is_bookmarked ? 'currentColor' : 'none'} size={14} />{event.is_bookmarked ? 'Saved' : 'Save event'}</button>}
          {event.registration_url && <a className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-brand-fill px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent" href={event.registration_url} rel="noopener noreferrer" target="_blank">Register<ArrowUpRight aria-hidden="true" size={13} /></a>}
          {event.location_id && <button className="min-h-10 rounded-lg border border-line px-3 py-2 text-[11px] font-semibold text-muted transition hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent" onClick={() => onShowMap(event)} type="button">Show on map</button>}
          {canEdit && <div className="ml-auto flex gap-1">
            <button aria-label={`Edit ${event.title}`} className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-brand" onClick={() => onEdit(event)} type="button"><Pencil aria-hidden="true" size={14} /></button>
            <button aria-label={`Delete ${event.title}`} className="rounded-lg p-2 text-muted hover:bg-status-unavailable/10 hover:text-status-unavailable" onClick={() => onDelete(event)} type="button"><Trash2 aria-hidden="true" size={14} /></button>
          </div>}
        </div>
      </div>
    </article>
  )
}

function Events({ user, onNavigate, visitor = false }) {
  const [tab, setTab] = useState('upcoming')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [bookmarkSaving, setBookmarkSaving] = useState(null)
  const [toast, setToast] = useState('')
  const canCreate = !visitor && (user?.role === 'faculty' || user?.role === 'admin')

  const load = useCallback(async () => {
    try {
      const path = visitor ? '/public/events' : tab === 'saved' ? '/events/bookmarks' : `/events${tab === 'upcoming' ? '?upcoming=true' : ''}`
      const result = await apiRequest(path)
      setItems(result)
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Events could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [tab, visitor])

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

  const handleBookmark = async (event) => {
    const nextState = !event.is_bookmarked
    setBookmarkSaving(event.id)
    setItems((current) => tab === 'saved' && !nextState
      ? current.filter((item) => item.id !== event.id)
      : current.map((item) => item.id === event.id ? { ...item, is_bookmarked: nextState } : item))
    try {
      await apiRequest(`/events/${event.id}/bookmark`, { method: nextState ? 'POST' : 'DELETE' })
    } catch (requestError) {
      setItems((current) => tab === 'saved' && event.is_bookmarked
        ? [...current, event]
        : current.map((item) => item.id === event.id ? { ...item, is_bookmarked: event.is_bookmarked } : item))
      setToast(requestError.message || 'Saved event could not be updated.')
    } finally {
      setBookmarkSaving(null)
    }
  }

  const handleSaved = () => {
    setEditing(null)
    setToast('Event saved.')
    refresh()
  }

  const handleCancelled = () => {
    setEditing(null)
    setToast('Event cancelled.')
    refresh()
  }

  const handleDelete = async () => {
    if (!deleting) return
    try {
      await apiRequest(`/events/${deleting.id}`, { method: 'DELETE' })
      setDeleting(null)
      setToast('Event deleted.')
      refresh()
    } catch (requestError) {
      setError(requestError.message || 'Event could not be deleted.')
      setDeleting(null)
    }
  }

  return (
    <section className="page-enter">
      <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">CAMPUS CALENDAR</p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-primary">Events</h1>
          <p className="mt-2 text-sm text-muted">Find upcoming workshops, talks, and campus activities.</p>
        </div>
        {canCreate && <button className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-brand-fill px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover sm:self-auto" onClick={() => setEditing({})} type="button"><Plus aria-hidden="true" size={15} />New event</button>}
      </header>

      {!visitor && <nav aria-label="Filter events" className="mb-5 flex flex-wrap gap-2">
        {['upcoming', 'all', 'saved'].map((value) => <button aria-pressed={tab === value} className={`rounded-full border px-4 py-2 text-[11px] font-semibold capitalize transition ${tab === value ? 'border-brand-accent bg-brand-accent/10 text-brand' : 'border-line bg-surface text-muted hover:border-brand-accent'}`} key={value} onClick={() => { setLoading(true); setError(''); setTab(value) }} type="button">{value === 'saved' ? 'Saved' : value === 'upcoming' ? 'Upcoming' : 'All'}</button>)}
      </nav>}

      {toast && <p className="mb-4 rounded-xl bg-status-available/10 px-4 py-3 text-xs font-semibold text-status-available" role="status">{toast}</p>}
      {error && <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-status-unavailable/10 px-4 py-3 text-xs text-status-unavailable" role="alert"><span>{error}</span><button className="rounded-lg border border-status-unavailable/35 bg-surface px-3 py-1.5 font-semibold" onClick={refresh} type="button">Retry</button></div>}
      {loading && <div aria-label="Loading events" className="grid gap-4">{[1, 2, 3].map((key) => <div className="skeleton-shimmer h-40 rounded-2xl" key={key} />)}</div>}
      {!loading && !error && items.length === 0 && <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center"><CalendarDays aria-hidden="true" className="mx-auto text-faint" size={25} /><h2 className="mt-3 font-display text-lg font-bold text-primary">{visitor ? 'No public events right now' : 'No events found'}</h2>{!visitor && <p className="mt-2 text-sm text-muted">{tab === 'saved' ? 'Save an event to find it here.' : 'New campus events will appear here.'}</p>}</div>}
      {!loading && !error && items.length > 0 && <div className="grid gap-4">{items.map((event) => <EventCard visitor={visitor} bookmarkSaving={bookmarkSaving === event.id} canEdit={!visitor && canManage(user, event)} event={event} key={event.id} onBookmark={handleBookmark} onDelete={setDeleting} onEdit={setEditing} onShowMap={() => onNavigate('Campus Map')} />)}</div>}

      {editing && <EventForm event={editing.id ? editing : null} onCancelled={handleCancelled} onClose={() => setEditing(null)} onSaved={handleSaved} />}
      {deleting && <Modal onClose={() => setDeleting(null)} size="max-w-md" title="Delete event?"><p className="text-sm leading-6 text-muted">Delete “{deleting.title}”? This will remove it from active event lists.</p><div className="mt-5 flex justify-end gap-2"><button className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-muted hover:bg-elevated" onClick={() => setDeleting(null)} type="button">Keep it</button><button className="rounded-xl bg-status-unavailable px-4 py-2.5 text-xs font-semibold text-white" onClick={handleDelete} type="button">Delete</button></div></Modal>}
    </section>
  )
}

export default Events
