import { useEffect, useState } from 'react'
import { Building2, MapPin, Phone, Search, X } from 'lucide-react'
import { apiRequest } from '../api/client.js'

function FacultyAvatar({ member, large = false }) {
  const [imageFailed, setImageFailed] = useState(false)
  const initials = member.name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  const size = large ? 'h-16 w-16 text-lg' : 'h-12 w-12 text-sm'

  if (member.photo_url && !imageFailed) {
    return (
      <img
        alt={member.name}
        className={`${size} shrink-0 rounded-2xl object-cover`}
        onError={() => setImageFailed(true)}
        src={member.photo_url}
      />
    )
  }

  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-2xl bg-violet-50 font-bold text-violet-700`}>
      {initials}
    </span>
  )
}

function AvailabilityPlaceholder() {
  return (
    <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-medium text-slate-400">
      Availability status coming later
    </span>
  )
}

function FacultyCard({ member, onSelect }) {
  return (
    <button
      className="flex h-full w-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-sm shadow-slate-100/60 transition hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-md hover:shadow-violet-100/60 focus:outline-none focus:ring-4 focus:ring-violet-50"
      onClick={() => onSelect(member)}
      type="button"
    >
      <div className="flex w-full items-start gap-3.5">
        <FacultyAvatar member={member} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-slate-900">{member.name}</span>
          {member.designation && (
            <span className="mt-1 block truncate text-[11px] text-slate-500">
              {member.designation}
            </span>
          )}
          {member.department && (
            <span className="mt-1 block truncate text-[10px] text-slate-400">
              {member.department}
            </span>
          )}
        </span>
      </div>

      {member.subjects?.length > 0 && (
        <span className="mt-4 flex flex-wrap gap-1.5">
          {member.subjects.map((subject) => (
            <span
              className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-semibold text-violet-700"
              key={subject}
            >
              {subject}
            </span>
          ))}
        </span>
      )}

      {member.staff_room && (
        <span className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-slate-500">
          <MapPin aria-hidden="true" size={13} className="text-slate-400" />
          {member.staff_room}
        </span>
      )}

      <span className="mt-auto pt-5">
        {/* Availability status placeholder: add a live badge here later. */}
        <AvailabilityPlaceholder />
      </span>
    </button>
  )
}

function FacultyDetail({ member, onClose }) {
  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        aria-labelledby="faculty-detail-title"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <FacultyAvatar large member={member} />
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-violet-600">
                Faculty directory
              </span>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900" id="faculty-detail-title">
                {member.name}
              </h2>
              {member.designation && (
                <span className="mt-1 block text-sm text-slate-500">{member.designation}</span>
              )}
            </span>
          </div>
          <button
            aria-label="Close faculty details"
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-7 grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
          <p className="text-[11px] text-slate-500">
            Faculty record <span className="font-semibold text-slate-800">#{member.id}</span>
          </p>
          <p className="text-[11px] text-slate-500">
            User ID <span className="font-semibold text-slate-800">{member.user_id}</span>
          </p>
          {member.department && (
            <p className="text-[11px] text-slate-500 sm:col-span-2">
              <Building2 aria-hidden="true" className="mr-1 inline text-slate-400" size={13} />
              {member.department}
            </p>
          )}
          {member.staff_room && (
            <p className="text-[11px] text-slate-500">
              <MapPin aria-hidden="true" className="mr-1 inline text-slate-400" size={13} />
              {member.staff_room}
            </p>
          )}
          {member.phone && (
            <p className="text-[11px] text-slate-500">
              <Phone aria-hidden="true" className="mr-1 inline text-slate-400" size={13} />
              {member.phone}
            </p>
          )}
          {member.photo_url && (
            <p className="break-all text-[11px] text-slate-500 sm:col-span-2">
              Photo: {member.photo_url}
            </p>
          )}
        </div>

        {member.subjects?.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Subjects
            </h3>
            <div className="flex flex-wrap gap-2">
              {member.subjects.map((subject) => (
                <span
                  className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-semibold text-violet-700"
                  key={subject}
                >
                  {subject}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 border-t border-slate-100 pt-5">
          {/* Availability status placeholder: add a live badge here later. */}
          <AvailabilityPlaceholder />
        </div>
      </section>
    </div>
  )
}

function Faculty() {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [members, setMembers] = useState([])
  const [selectedMember, setSelectedMember] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [searchRevision, setSearchRevision] = useState(0)

  useEffect(() => {
    const nextQuery = query.trim()
    if (nextQuery === debouncedQuery) return undefined

    const timeout = setTimeout(() => {
      setLoading(true)
      setError('')
      setDebouncedQuery(nextQuery)
      setSearchRevision((revision) => revision + 1)
    }, 300)
    return () => clearTimeout(timeout)
  }, [debouncedQuery, query])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const search = debouncedQuery
      ? `?q=${encodeURIComponent(debouncedQuery)}`
      : ''

    apiRequest(`/faculty${search}`, { signal: controller.signal })
      .then((result) => {
        if (!Array.isArray(result)) throw new Error('Faculty response is not a list')
        if (active) setMembers(result)
      })
      .catch((requestError) => {
        if (!active || requestError.name === 'AbortError') return
        setError(requestError.message || 'Faculty could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [debouncedQuery, retry, searchRevision])

  const retryLoad = () => {
    setError('')
    setLoading(true)
    setRetry((attempt) => attempt + 1)
  }

  return (
    <section>
      <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-[11px] font-semibold text-slate-400">MEET YOUR CAMPUS COMMUNITY</p>
          <h1 className="text-[27px] font-bold tracking-[-0.04em] text-slate-900 sm:text-[30px]">
            Faculty directory
          </h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-slate-500">
            Find faculty by name, subject, or designation.
          </p>
        </div>

        <label className="relative block w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            size={16}
          />
          <input
            aria-label="Search faculty"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-xs text-slate-700 shadow-sm shadow-slate-100 outline-none transition placeholder:text-slate-400 focus:border-violet-300 focus:ring-4 focus:ring-violet-50"
            onChange={(event) => {
              setQuery(event.target.value)
            }}
            placeholder="Search faculty..."
            type="search"
            value={query}
          />
        </label>
      </div>

      {loading && (
        <p className="mb-4 text-xs text-slate-500" role="status">
          Loading faculty...
        </p>
      )}
      {error && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-700" role="alert">
          <span>{error}</span>
          <button
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 font-semibold hover:bg-rose-100"
            onClick={retryLoad}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && members.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">
          No faculty found
        </div>
      )}

      {!error && members.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {members.map((member) => (
            <FacultyCard key={member.id} member={member} onSelect={setSelectedMember} />
          ))}
        </div>
      )}

      {selectedMember && (
        <FacultyDetail
          key={selectedMember.id}
          member={selectedMember}
          onClose={() => setSelectedMember(null)}
        />
      )}
    </section>
  )
}

export default Faculty
