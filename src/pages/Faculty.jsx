import { useCallback, useEffect, useState } from "react";
import { Building2, MapPin, Phone, Search, X } from "lucide-react";
import { apiRequest } from "../api/client.js";
import { useAuth } from "../auth/useAuth.js";

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function availabilityTime(value) {
  if (!value) return "";
  const date = /^\d{2}:\d{2}$/.test(value)
    ? new Date(`2000-01-01T${value}:00+05:30`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function StatusBadge({ availability, loading, failed }) {
  if (loading)
    return (
      <span
        aria-label="Loading availability"
        className="skeleton-shimmer inline-block h-6 w-32 rounded-full"
      />
    );
  if (failed)
    return (
      <span className="inline-flex rounded-full bg-elevated px-2.5 py-1 text-[10px] font-medium text-muted">
        Status unavailable
      </span>
    );
  const status = availability?.status || "unknown";
  const styles = {
    in_class: "bg-status-class/10 text-status-class border-status-class/35",
    available:
      "bg-status-available/10 text-status-available border-status-available/35",
    off_hours: "bg-elevated text-muted border-line",
    holiday:
      "bg-status-holiday/10 text-status-holiday border-status-holiday/35",
    unavailable:
      "bg-status-unavailable/10 text-status-unavailable border-status-unavailable/35",
    unknown: "bg-elevated text-muted border-line",
  };
  const labels = {
    in_class: `In class until ${availabilityTime(availability?.until)}`,
    available: "Available",
    off_hours: "Outside college hours",
    holiday: "Holiday",
    unavailable: `Unavailable${availability?.until ? ` until ${availabilityTime(availability.until)}` : ""}`,
    unknown: "No timetable",
  };
  const nextClass = availability?.nextClass;
  const day = nextClass ? WEEKDAYS[nextClass.day - 1]?.slice(0, 3) : "";
  return (
    <span
      className={`inline-flex flex-col items-start gap-0.5 rounded-xl border px-2.5 py-1.5 text-[10px] font-semibold ${styles[status] || styles.unknown}`}
    >
      <span className="inline-flex items-center gap-1.5">
        <span
          className={`h-1.5 w-1.5 rounded-full bg-current ${status === "available" || status === "in_class" ? "status-pulse" : ""}`}
        />
        {labels[status] || "No timetable"}
      </span>
      {status === "in_class" &&
        (availability?.subject || availability?.room) && (
          <span className="font-medium">
            {[availability.subject, availability.room]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      {(status === "holiday" || status === "unavailable") &&
        availability?.reason && (
          <span className="max-w-full truncate font-medium">
            {availability.reason}
          </span>
        )}
      {status === "off_hours" && nextClass && (
        <span className="font-medium">
          Next: {day} {availabilityTime(nextClass.start_time)}
          {nextClass.subject ? ` ${nextClass.subject}` : ""}
        </span>
      )}
    </span>
  );
}

function localInputValue(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

function inputToIso(value) {
  return value ? `${value}:00+05:30` : "";
}

function FacultyAvatar({ member, status, large = false }) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials = member.name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const size = `${large ? "h-16 w-16 text-lg" : "h-12 w-12 text-sm"} ring-2 ring-offset-2 ring-offset-surface ${status === "available" ? "ring-status-available" : status === "in_class" ? "ring-status-class" : status === "unavailable" ? "ring-status-unavailable" : status === "holiday" ? "ring-status-holiday" : "ring-line"}`;

  if (member.photo_url && !imageFailed) {
    return (
      <img
        alt={member.name}
        className={`${size} shrink-0 rounded-2xl object-cover`}
        onError={() => setImageFailed(true)}
        src={member.photo_url}
      />
    );
  }

  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center rounded-2xl bg-brand-accent/10 font-bold text-brand`}
    >
      {initials}
    </span>
  );
}

function FacultyCard({
  member,
  availability,
  availabilityLoading,
  availabilityFailed,
  onSelect,
}) {
  return (
    <button
      className="flex h-full w-full flex-col rounded-2xl border border-line/80 bg-surface p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md focus:outline-none focus:ring-4 focus:ring-brand"
      onClick={() => onSelect(member)}
      type="button"
    >
      <div className="flex w-full items-start gap-3.5">
        <FacultyAvatar member={member} status={availability?.status} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-primary">
            {member.name}
          </span>
          {member.designation && (
            <span className="mt-1 block truncate text-[11px] text-muted">
              {member.designation}
            </span>
          )}
          {member.department && (
            <span className="mt-1 block truncate text-[10px] text-faint">
              {member.department}
            </span>
          )}
        </span>
      </div>

      {member.subjects?.length > 0 && (
        <span className="mt-4 flex flex-wrap gap-1.5">
          {member.subjects.map((subject) => (
            <span
              className="rounded-full bg-brand-accent/10 px-2.5 py-1 text-[10px] font-semibold text-brand"
              key={subject}
            >
              {subject}
            </span>
          ))}
        </span>
      )}

      {member.staff_room && (
        <span className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-muted">
          <MapPin aria-hidden="true" size={13} className="text-faint" />
          {member.staff_room}
        </span>
      )}

      <span className="mt-auto pt-5">
        <StatusBadge
          availability={availability}
          loading={availabilityLoading}
          failed={availabilityFailed}
        />
      </span>
    </button>
  );
}

function FacultyDetail({
  member,
  availability,
  availabilityLoading,
  availabilityFailed,
  canManageAvailability,
  refreshAvailability,
  onClose,
}) {
  const [timetable, setTimetable] = useState([]);
  const [timetableError, setTimetableError] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/timetable/${member.id}`, { signal: controller.signal })
      .then((entries) => setTimetable(Array.isArray(entries) ? entries : []))
      .catch((error) => {
        if (error.name !== "AbortError")
          setTimetableError("Timetable could not be loaded.");
      });
    return () => controller.abort();
  }, [member.id]);

  const today = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(new Date());
  const dayEntries = (day) =>
    timetable.filter((entry) => entry.day_of_week === day);
  const setQuickUntil = (kind) => {
    const now = new Date();
    if (kind === "hour") now.setTime(now.getTime() + 60 * 60 * 1000);
    else {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);
      const date = Object.fromEntries(
        parts.map(({ type, value }) => [type, value]),
      );
      setUntil(`${date.year}-${date.month}-${date.day}T23:59`);
      return;
    }
    setUntil(localInputValue(now));
  };

  const submitOverride = async (event) => {
    event.preventDefault();
    setSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest("/faculty/availability/override", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          faculty_id: member.id,
          status: "unavailable",
          reason,
          until: inputToIso(until),
        }),
      });
      setActionMessage("Availability updated.");
      await refreshAvailability();
    } catch (error) {
      setActionError(error.message || "Availability could not be updated.");
    } finally {
      setSaving(false);
    }
  };

  const clearOverride = async () => {
    setSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      await apiRequest(`/faculty/${member.id}/availability/override`, {
        method: "DELETE",
      });
      setActionMessage("Availability override cleared.");
      await refreshAvailability();
    } catch (error) {
      setActionError(error.message || "Override could not be cleared.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay/40 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="faculty-detail-title"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-surface p-6 shadow-xl sm:p-8"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <FacultyAvatar
              large
              member={member}
              status={availability?.status}
            />
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-brand">
                Faculty directory
              </span>
              <h2
                className="mt-1 text-xl font-bold tracking-tight text-primary"
                id="faculty-detail-title"
              >
                {member.name}
              </h2>
              {member.designation && (
                <span className="mt-1 block text-sm text-muted">
                  {member.designation}
                </span>
              )}
            </span>
          </div>
          <button
            aria-label="Close faculty details"
            className="rounded-xl p-2 text-faint transition hover:bg-elevated hover:text-primary"
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-7 grid gap-4 rounded-2xl bg-elevated p-4 sm:grid-cols-2">
          <p className="text-[11px] text-muted">
            Faculty record{" "}
            <span className="font-semibold text-primary">#{member.id}</span>
          </p>
          <p className="text-[11px] text-muted">
            User ID{" "}
            <span className="font-semibold text-primary">{member.user_id}</span>
          </p>
          {member.department && (
            <p className="text-[11px] text-muted sm:col-span-2">
              <Building2
                aria-hidden="true"
                className="mr-1 inline text-faint"
                size={13}
              />
              {member.department}
            </p>
          )}
          {member.staff_room && (
            <p className="text-[11px] text-muted">
              <MapPin
                aria-hidden="true"
                className="mr-1 inline text-faint"
                size={13}
              />
              {member.staff_room}
            </p>
          )}
          {member.phone && (
            <p className="text-[11px] text-muted">
              <Phone
                aria-hidden="true"
                className="mr-1 inline text-faint"
                size={13}
              />
              {member.phone}
            </p>
          )}
          {member.photo_url && (
            <p className="break-all text-[11px] text-muted sm:col-span-2">
              Photo: {member.photo_url}
            </p>
          )}
        </div>

        {member.subjects?.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
              Subjects
            </h3>
            <div className="flex flex-wrap gap-2">
              {member.subjects.map((subject) => (
                <span
                  className="rounded-full bg-brand-accent/10 px-3 py-1.5 text-[11px] font-semibold text-brand"
                  key={subject}
                >
                  {subject}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 border-t border-line pt-5">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
            Availability
          </h3>
          <StatusBadge
            availability={availability}
            loading={availabilityLoading}
            failed={availabilityFailed}
          />
        </div>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
            Weekly timetable
          </h3>
          {timetableError ? (
            <p className="text-xs text-status-unavailable">{timetableError}</p>
          ) : (
            <div className="space-y-2">
              {WEEKDAYS.slice(0, 6).map((day, index) => {
                const entries = dayEntries(index + 1);
                return (
                  <div
                    className={`rounded-xl p-3 ${today === day ? "bg-brand-accent/10 ring-1 ring-brand" : "bg-elevated"}`}
                    key={day}
                  >
                    <h4 className="text-xs font-bold text-primary">
                      {day}
                      {today === day ? " · Today" : ""}
                    </h4>
                    {entries.length ? (
                      <ul className="mt-2 space-y-1.5">
                        {entries.map((entry, itemIndex) => (
                          <li
                            className="text-[11px] text-muted"
                            key={`${entry.start_time}-${itemIndex}`}
                          >
                            <span className="font-semibold text-primary">
                              {availabilityTime(entry.start_time)}–
                              {availabilityTime(entry.end_time)}
                            </span>
                            {" · "}
                            {entry.subject}
                            {entry.room ? ` · ${entry.room}` : ""}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[11px] text-faint">No classes</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {canManageAvailability && (
          <section className="mt-6 border-t border-line pt-5">
            <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
              Set my availability
            </h3>
            {availability?.status === "unavailable" && availability.until && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-status-unavailable/10 p-3 text-xs text-status-unavailable">
                <span>
                  Active override until {availabilityTime(availability.until)}
                  {availability.reason ? ` · ${availability.reason}` : ""}
                </span>
                <button
                  className="rounded-lg bg-surface px-3 py-1.5 font-semibold"
                  disabled={saving}
                  onClick={clearOverride}
                  type="button"
                >
                  Clear
                </button>
              </div>
            )}
            <form className="space-y-3" onSubmit={submitOverride}>
              <label className="block text-xs font-medium text-muted">
                Status
                <select
                  className="mt-1 block h-10 w-full rounded-xl border border-line bg-elevated px-3 text-xs text-primary"
                  disabled
                  value="unavailable"
                >
                  <option value="unavailable">Unavailable</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-muted">
                Reason
                <input
                  className="mt-1 block h-10 w-full rounded-xl border border-line bg-elevated px-3 text-xs text-primary placeholder:text-faint"
                  maxLength={120}
                  onChange={(event) => setReason(event.target.value)}
                  value={reason}
                />
              </label>
              <label className="block text-xs font-medium text-muted">
                Until
                <input
                  className="mt-1 block h-10 w-full rounded-xl border border-line bg-elevated px-3 text-xs text-primary"
                  onChange={(event) => setUntil(event.target.value)}
                  required
                  type="datetime-local"
                  value={until}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  className="rounded-lg bg-elevated px-3 py-1.5 text-[11px] font-semibold text-muted"
                  onClick={() => setQuickUntil("hour")}
                  type="button"
                >
                  1 hour
                </button>
                <button
                  className="rounded-lg bg-elevated px-3 py-1.5 text-[11px] font-semibold text-muted"
                  onClick={() => setQuickUntil("today")}
                  type="button"
                >
                  Rest of today
                </button>
                <button
                  className="ml-auto rounded-lg bg-brand-fill px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-brand-hover focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60"
                  disabled={saving}
                  type="submit"
                >
                  {saving ? "Saving…" : "Set unavailable"}
                </button>
              </div>
            </form>
            {actionMessage && (
              <p className="mt-3 text-xs text-status-available" role="status">
                {actionMessage}
              </p>
            )}
            {actionError && (
              <p className="mt-3 text-xs text-status-unavailable" role="alert">
                {actionError}
              </p>
            )}
          </section>
        )}
      </section>
    </div>
  );
}

function Faculty() {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [members, setMembers] = useState([]);
  const [selectedMember, setSelectedMember] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [searchRevision, setSearchRevision] = useState(0);
  const [availabilityById, setAvailabilityById] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [simulatedAt, setSimulatedAt] = useState("");

  const availabilityQuery =
    import.meta.env.DEV && simulatedAt
      ? `?at=${encodeURIComponent(inputToIso(simulatedAt))}`
      : "";

  const refreshAvailability = useCallback(async () => {
    setAvailabilityFailed(false);
    try {
      const result = await apiRequest(
        `/faculty/availability${availabilityQuery}`,
      );
      if (!Array.isArray(result))
        throw new Error("Availability response is not a list");
      setAvailabilityById(
        Object.fromEntries(result.map((entry) => [entry.faculty_id, entry])),
      );
      setAvailabilityFailed(false);
    } catch {
      setAvailabilityFailed(true);
    } finally {
      setAvailabilityLoading(false);
    }
  }, [availabilityQuery]);

  useEffect(() => {
    const initialFetch = window.setTimeout(refreshAvailability, 0);
    const interval = window.setInterval(refreshAvailability, 60000);
    return () => {
      window.clearTimeout(initialFetch);
      window.clearInterval(interval);
    };
  }, [refreshAvailability]);

  useEffect(() => {
    const nextQuery = query.trim();
    if (nextQuery === debouncedQuery) return undefined;

    const timeout = setTimeout(() => {
      setLoading(true);
      setError("");
      setDebouncedQuery(nextQuery);
      setSearchRevision((revision) => revision + 1);
    }, 300);
    return () => clearTimeout(timeout);
  }, [debouncedQuery, query]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const search = debouncedQuery
      ? `?q=${encodeURIComponent(debouncedQuery)}`
      : "";

    apiRequest(`/faculty${search}`, { signal: controller.signal })
      .then((result) => {
        if (!Array.isArray(result))
          throw new Error("Faculty response is not a list");
        if (active) setMembers(result);
      })
      .catch((requestError) => {
        if (!active || requestError.name === "AbortError") return;
        setError(requestError.message || "Faculty could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedQuery, retry, searchRevision]);

  const retryLoad = () => {
    setError("");
    setLoading(true);
    setRetry((attempt) => attempt + 1);
  };

  return (
    <section className="page-enter">
      <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-[11px] font-semibold text-faint">
            MEET YOUR CAMPUS COMMUNITY
          </p>
          <h1 className="text-[27px] font-bold tracking-[-0.04em] text-primary sm:text-[30px]">
            Faculty directory
          </h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted">
            Find faculty by name, subject, or designation.
          </p>
        </div>

        <label className="relative block w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
            size={16}
          />
          <input
            aria-label="Search faculty"
            className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-4 text-xs text-primary shadow-sm outline-none transition placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand"
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Search faculty..."
            type="search"
            value={query}
          />
        </label>
      </div>

      {import.meta.env.DEV && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-brand-accent/35 bg-brand-accent/10 px-4 py-3">
          <label
            className="text-[11px] font-semibold text-brand"
            htmlFor="faculty-time-simulator"
          >
            Simulate time (dev only)
          </label>
          <input
            id="faculty-time-simulator"
            className="h-9 rounded-lg border border-brand-accent bg-surface px-3 text-xs text-primary"
            onChange={(event) => setSimulatedAt(event.target.value)}
            type="datetime-local"
            value={simulatedAt}
          />
          <button
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand-accent/10"
            onClick={() => setSimulatedAt("")}
            type="button"
          >
            Reset
          </button>
        </div>
      )}

      {loading && (
        <p className="mb-4 text-xs text-muted" role="status">
          Loading faculty...
        </p>
      )}
      {error && (
        <div
          className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-status-unavailable/10 px-4 py-3 text-xs text-status-unavailable"
          role="alert"
        >
          <span>{error}</span>
          <button
            className="rounded-lg border border-status-unavailable bg-surface px-3 py-1.5 font-semibold hover:bg-status-unavailable/10"
            onClick={retryLoad}
            type="button"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && members.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-sm text-muted">
          No faculty found
        </div>
      )}

      {!error && members.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {members.map((member) => (
            <FacultyCard
              availability={availabilityById[member.id]}
              availabilityFailed={availabilityFailed}
              availabilityLoading={availabilityLoading}
              key={member.id}
              member={member}
              onSelect={setSelectedMember}
            />
          ))}
        </div>
      )}

      {selectedMember && (
        <FacultyDetail
          key={selectedMember.id}
          availability={availabilityById[selectedMember.id]}
          availabilityFailed={availabilityFailed}
          availabilityLoading={availabilityLoading}
          canManageAvailability={
            user?.role === "admin" ||
            (user?.role === "faculty" && selectedMember.user_id === user.id)
          }
          member={selectedMember}
          refreshAvailability={refreshAvailability}
          onClose={() => setSelectedMember(null)}
        />
      )}
    </section>
  );
}

export default Faculty;
