import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Building2,
  Check,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Search,
  X,
} from "lucide-react";
import { apiRequest } from "../api/client.js";
import { useAuth } from "../auth/useAuth.js";
import { inputToIso } from "../utils/assistantChat.js";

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
  const override =
    availability?.source === "override" ? availability.override : null;
  const styles = {
    in_class: "bg-status-class/10 text-status-class border-status-class/35",
    available: availability?.availability_state === "on_break"
      ? "bg-status-holiday/10 text-status-holiday border-status-holiday/35"
      : "bg-status-available/10 text-status-available border-status-available/35",
    off_hours: "bg-elevated text-muted border-line",
    holiday:
      "bg-status-holiday/10 text-status-holiday border-status-holiday/35",
    unavailable:
      "bg-status-unavailable/10 text-status-unavailable border-status-unavailable/35",
    unknown: "bg-elevated text-muted border-line",
  };
  const labels = {
    in_class: `In class until ${availabilityTime(availability?.until)}`,
    available: availability?.availability_state === "on_break" ? availability.reason : "Free according to timetable",
    off_hours: "Outside college hours",
    holiday: "Holiday",
    unavailable: `Unavailable${!override && availability?.until ? ` until ${availabilityTime(availability.until)}` : ""}`,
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
        (availability?.subject || availability?.room || availability?.section) && (
          <span className="font-medium">
            {[availability.subject, availability.section, availability.room]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      {(status === "holiday" || status === "unavailable") &&
        availability?.reason &&
        !override && (
          <span className="max-w-full truncate font-medium">
            {availability.reason}
          </span>
        )}
      {override && (
        <span className="flex flex-col gap-0.5 font-medium">
          <span className="text-[9px] font-bold uppercase tracking-wide">
            Marked by faculty
          </span>
          {override.reason && (
            <span className="max-w-full truncate">{override.reason}</span>
          )}
          {override.ends_at && (
            <span>until {availabilityTime(override.ends_at)}</span>
          )}
        </span>
      )}
      {(status === "off_hours" || status === "available") && nextClass && (
        <span className="font-medium">
          Next: {day} {availabilityTime(nextClass.start_time)}
          {nextClass.subject ? ` ${nextClass.subject}` : ""}
        </span>
      )}
      {availability?.nextFreePeriod && (
        <span className="font-medium">Next timetable-free period: {availabilityTime(availability.nextFreePeriod.start_time)}–{availabilityTime(availability.nextFreePeriod.end_time)}</span>
      )}
    </span>
  );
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

function NavigateToFacultyButton({ member, availability, onNavigate }) {
  const destination = availability?.destination;
  if (!destination) return null;

  if (!destination.locationId) {
    const destinationType =
      destination.kind === "staff_room" ? "Staff room" : "Class";

    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p
          className="inline-flex min-w-0 items-center gap-1.5 text-[10px] leading-relaxed text-muted"
          role="status"
        >
          <MapPin aria-hidden="true" className="shrink-0 text-faint" size={13} />
          <span className="break-words">
            {destinationType}: {destination.label}
          </span>
        </p>
        <button
          aria-label="Open campus map"
          className="inline-flex min-h-8 items-center justify-center rounded-lg px-3 py-1.5 text-[11px] font-semibold text-muted transition hover:bg-elevated hover:text-primary focus:outline-none focus:ring-4 focus:ring-brand"
          onClick={() => onNavigate()}
          type="button"
        >
          Open campus map
        </button>
      </div>
    );
  }

  const label =
    destination.kind === "class" ? "Go to class" : "Go to staff room";

  return (
    <div className="mt-3">
      <button
        aria-label={`Navigate to ${member.name}`}
        className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-brand-accent/40 bg-brand-accent/10 px-3 py-2 text-[11px] font-semibold text-brand transition hover:bg-brand-accent/15 focus:outline-none focus:ring-4 focus:ring-brand disabled:cursor-not-allowed disabled:opacity-60"
        onClick={() => {
          if (!destination?.locationId) return;
          const simulatedNow = import.meta.env.DEV
            ? document.getElementById("faculty-time-simulator")?.value
            : "";
          const asOf = simulatedNow
            ? inputToIso(simulatedNow)
            : new Date().toISOString();
          onNavigate({
            destinationId: destination.locationId,
            facultyName: member.name,
            label: destination.label,
            asOf,
          });
        }}
        type="button"
      >
        <Navigation aria-hidden="true" size={14} />
        {label}
      </button>
    </div>
  );
}

function MessageFacultyButton({ member, onOpenMessages }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  const openConversation = async () => {
    setOpening(true);
    setError("");
    try {
      await onOpenMessages(member.id);
    } catch (requestError) {
      setError(requestError.message || "Conversation could not be opened.");
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="mt-3">
      <button
        aria-label={`Message ${member.name}`}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line px-3 text-[11px] font-semibold text-muted transition hover:bg-elevated hover:text-primary focus:outline-none focus:ring-4 focus:ring-brand disabled:cursor-wait disabled:opacity-60"
        disabled={opening}
        onClick={() => void openConversation()}
        type="button"
      >
        <MessageSquare aria-hidden="true" size={14} />
        {opening ? "Opening..." : "Message"}
      </button>
      {error && <p className="mt-2 text-[10px] text-status-unavailable" role="alert">{error}</p>}
    </div>
  );
}

function AvailabilityToggle({
  member,
  availability,
  canManageAvailability,
  availabilityLoading,
  availabilityQuery,
  refreshAvailability,
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duration, setDuration] = useState("60");
  const [selectedReason, setSelectedReason] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [customUntil, setCustomUntil] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const rootRef = useRef(null);
  const switchRef = useRef(null);
  const firstOptionRef = useRef(null);
  const popoverId = useId();
  const status = availability?.status || "unknown";
  const checked = status === "available";
  const hasOverride = availability?.source === "override";
  const nextStatus = checked ? "unavailable" : "available";
  const reasonOptions =
    nextStatus === "available"
      ? ["Class cancelled", "Free period", "In staff room"]
      : ["Meeting", "Lunch", "Away from desk"];
  const canUseClassEnd = nextStatus === "available" && status === "in_class";

  useEffect(() => {
    if (!open) return undefined;
    firstOptionRef.current?.focus();
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      switchRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const openPopover = () => {
    setSelectedReason("");
    setCustomReason("");
    setCustomUntil("");
    setDuration(canUseClassEnd ? "class_end" : "60");
    setActionError("");
    setActionMessage("");
    setOpen(true);
  };

  const runAction = async (targetStatus) => {
    setSaving(true);
    setActionError("");
    setActionMessage("");
    let response;
    let actionErrorMessage = "";
    try {
      if (targetStatus === "clear") {
        await apiRequest(`/faculty/${member.id}/availability/override`, {
          method: "DELETE",
        });
      } else {
        const reason = [selectedReason, customReason.trim()]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 120);
        const body = {
          faculty_id: member.id,
          status: targetStatus,
          reason,
        };
        if (duration === "advanced") {
          if (!customUntil) {
            setActionError("Choose an end time for the advanced duration.");
            setSaving(false);
            return;
          }
          body.ends_at = inputToIso(customUntil);
        } else {
          body.duration = /^\d+$/.test(duration) ? Number(duration) : duration;
        }
        response = await apiRequest(
          `/faculty/availability/override${availabilityQuery}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          },
        );
      }
    } catch (error) {
      actionErrorMessage =
        error.message || "Availability could not be updated.";
    }

    let refreshed;
    try {
      refreshed = await refreshAvailability();
    } catch {
      refreshed = false;
    }

    if (actionErrorMessage) {
      setActionError(actionErrorMessage);
    } else if (!refreshed) {
      setActionError("The change could not be confirmed because status failed to refresh.");
    } else if (targetStatus === "clear") {
      setActionMessage("Availability override cleared; timetable status restored.");
      setOpen(false);
      switchRef.current?.focus();
    } else {
      const end = response?.ends_at || response?.until;
      setActionMessage(
        end
          ? `You're now shown as ${targetStatus} until ${availabilityTime(end)}`
          : "Availability updated.",
      );
      setOpen(false);
      switchRef.current?.focus();
    }
    setSaving(false);
  };

  if (!canManageAvailability) return null;

  return (
    <div className="relative mt-3" ref={rootRef}>
      <div className="flex min-h-10 items-center gap-2">
        <button
          aria-checked={checked}
          aria-controls={open ? popoverId : undefined}
          aria-expanded={open}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-xs font-semibold text-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:cursor-wait disabled:opacity-60"
          disabled={saving || availabilityLoading}
          onClick={() => {
            if (hasOverride) {
              void runAction("clear");
            } else if (open) {
              setOpen(false);
            } else {
              openPopover();
            }
          }}
          ref={switchRef}
          role="switch"
          type="button"
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${checked ? "bg-status-available" : "bg-line"}`}
          >
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface shadow-sm transition-transform ${checked ? "translate-x-[22px]" : "translate-x-0.5"}`}
            />
          </span>
          <span>I'm available</span>
        </button>
        {saving && (
          <span className="text-[10px] text-muted" role="status">
            Saving…
          </span>
        )}
      </div>

      {open && (
        <section
          aria-labelledby={`${popoverId}-title`}
          className="absolute left-0 top-full z-30 mt-2 w-[min(21rem,calc(100vw-2.5rem))] rounded-2xl border border-line bg-surface p-4 shadow-xl"
          id={popoverId}
          role="dialog"
        >
          <div className="flex items-start justify-between gap-3">
            <h3
              className="text-sm font-bold text-primary"
              id={`${popoverId}-title`}
            >
              Mark {member.name} {nextStatus}
            </h3>
            <button
              aria-label="Close availability options"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-elevated focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30"
              onClick={() => {
                setOpen(false);
                switchRef.current?.focus();
              }}
              type="button"
            >
              <X aria-hidden="true" size={16} />
            </button>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-faint">
              Reason
            </p>
            <div className="flex flex-wrap gap-2">
              {reasonOptions.map((reason, index) => (
                <button
                  aria-pressed={selectedReason === reason}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${selectedReason === reason ? "border-brand-accent bg-brand-accent/10 text-brand" : "border-line bg-elevated text-muted hover:text-primary"}`}
                  key={reason}
                  onClick={() => setSelectedReason(selectedReason === reason ? "" : reason)}
                  ref={index === 0 ? firstOptionRef : undefined}
                  type="button"
                >
                  {selectedReason === reason && (
                    <Check aria-hidden="true" size={13} />
                  )}
                  {reason}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-[11px] font-medium text-muted">
              Add a note (optional)
              <input
                className="mt-1 h-10 w-full rounded-xl border border-line bg-elevated px-3 text-xs text-primary placeholder:text-faint focus:border-brand-accent focus:outline-none focus:ring-4 focus:ring-brand/20"
                maxLength={120}
                onChange={(event) => setCustomReason(event.target.value)}
                placeholder="Up to 120 characters"
                value={customReason}
              />
            </label>
          </div>

          <div className="mt-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-faint">
              Duration
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                ...(canUseClassEnd
                  ? [{ value: "class_end", label: "Until this class ends" }]
                  : []),
                { value: "60", label: "1 hour" },
                { value: "rest_of_day", label: "Rest of today" },
              ].map((option) => (
                <button
                  aria-pressed={duration === option.value}
                  className={`inline-flex min-h-10 items-center rounded-full border px-3 text-[11px] font-semibold transition ${duration === option.value ? "border-brand-accent bg-brand-accent/10 text-brand" : "border-line bg-elevated text-muted hover:text-primary"}`}
                  key={option.value}
                  onClick={() => setDuration(option.value)}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
              <button
                aria-pressed={duration === "advanced"}
                className={`inline-flex min-h-10 items-center rounded-full border px-3 text-[11px] font-semibold transition ${duration === "advanced" ? "border-brand-accent bg-brand-accent/10 text-brand" : "border-line bg-elevated text-muted hover:text-primary"}`}
                onClick={() => setDuration("advanced")}
                type="button"
              >
                Advanced
              </button>
            </div>
            {duration === "advanced" && (
              <label className="mt-3 block text-[11px] font-medium text-muted">
                Until (Asia/Kolkata)
                <input
                  className="mt-1 h-10 w-full rounded-xl border border-line bg-elevated px-3 text-xs text-primary focus:border-brand-accent focus:outline-none focus:ring-4 focus:ring-brand/20"
                  onChange={(event) => setCustomUntil(event.target.value)}
                  required
                  type="datetime-local"
                  value={customUntil}
                />
              </label>
            )}
          </div>

          {actionError && (
            <p className="mt-3 text-xs text-status-unavailable" role="alert">
              {actionError}
            </p>
          )}
          <button
            className="mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-brand-fill px-4 text-xs font-semibold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:cursor-wait disabled:opacity-60"
            disabled={saving}
            onClick={() => void runAction(nextStatus)}
            type="button"
          >
            {saving ? "Saving…" : `Confirm ${nextStatus}`}
          </button>
        </section>
      )}

      {actionMessage && (
        <p className="mt-2 text-[11px] font-medium text-status-available" role="status">
          {actionMessage}
        </p>
      )}
      {!open && actionError && (
        <p className="mt-2 text-[11px] text-status-unavailable" role="alert">
          {actionError}
        </p>
      )}
    </div>
  );
}

function FacultyCard({
  member,
  availability,
  availabilityLoading,
  availabilityFailed,
  canManageAvailability,
  availabilityQuery,
  refreshAvailability,
  onSelect,
  onNavigate,
  canMessage,
  onOpenMessages,
}) {
  return (
    <article className="flex h-full flex-col rounded-2xl border border-line/80 bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-accent hover:shadow-md">
      <button
        className="flex w-full flex-col text-left focus:outline-none focus:ring-4 focus:ring-brand"
        onClick={() => onSelect(member)}
        type="button"
      >
        <span className="flex w-full items-start gap-3.5">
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
          {!member.account_linked && (
            <span className="mt-1 block truncate text-[10px] font-medium text-status-holiday">
              Account not linked · messaging unavailable
            </span>
          )}
          {member.verification_status === "missing_photo" && (
            <span className="mt-1 block truncate text-[10px] text-faint">Photo needs review</span>
          )}
          {member.verification_status === "needs_verification" && (
            <span className="mt-1 block truncate text-[10px] text-faint">Needs verification</span>
          )}
        </span>
        </span>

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
      <NavigateToFacultyButton
        availability={availability}
        member={member}
        onNavigate={onNavigate}
      />
      {canMessage && (
        <MessageFacultyButton member={member} onOpenMessages={onOpenMessages} />
      )}
      {canManageAvailability && (
        <AvailabilityToggle
          availability={availability}
          availabilityLoading={availabilityLoading}
          availabilityQuery={availabilityQuery}
          canManageAvailability={canManageAvailability}
          member={member}
          refreshAvailability={refreshAvailability}
        />
      )}
    </article>
  );
}

function FacultyDetail({
  member,
  availability,
  availabilityLoading,
  availabilityFailed,
  canManageAvailability,
  refreshAvailability,
  availabilityQuery,
  onNavigate,
  canMessage,
  canEditDirectory,
  onProfileUpdated,
  onOpenMessages,
  onClose,
}) {
  const [timetable, setTimetable] = useState([]);
  const [timetableError, setTimetableError] = useState("");
  const [requestOpen, setRequestOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    if (!member.account_linked) return undefined;
    const controller = new AbortController();
    apiRequest(`/timetable/${member.id}`, { signal: controller.signal })
      .then((entries) => setTimetable(Array.isArray(entries) ? entries : []))
      .catch((error) => {
        if (error.name !== "AbortError")
          setTimetableError("Timetable could not be loaded.");
      });
    return () => controller.abort();
  }, [member.id, member.account_linked]);

  const today = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
  }).format(new Date());
  const dayEntries = (day) =>
    timetable.filter((entry) => entry.day_of_week === day);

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
        {member.official_email && (
          <p className="break-all text-[11px] text-muted sm:col-span-2">
            Official email: <a className="text-brand underline" href={`mailto:${member.official_email}`}>{member.official_email}</a>
          </p>
        )}
        {member.profile_url && (
          <p className="break-all text-[11px] text-muted sm:col-span-2">
            Official profile: <a className="text-brand underline" href={member.profile_url} rel="noreferrer" target="_blank">BMSIT CSE faculty page</a>
          </p>
        )}
        {member.photo_url && (
            <p className="break-all text-[11px] text-muted sm:col-span-2">
              Photo: {member.photo_url}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px]">
          <span className="rounded-full bg-elevated px-2.5 py-1 font-semibold text-muted">
            {member.verification_status === "verified" ? "Verified" : member.verification_status === "missing_photo" ? "Missing photograph" : "Needs verification"}
          </span>
          {!member.account_linked && <span className="rounded-full bg-status-holiday/10 px-2.5 py-1 font-semibold text-status-holiday">Account not linked</span>}
          {canEditDirectory && member.possible_duplicate && <span className="rounded-full bg-status-warn/10 px-2.5 py-1 font-semibold text-status-warn">Possible duplicate name</span>}
          {canEditDirectory && (
            <button className="rounded-lg border border-line px-2.5 py-1.5 font-semibold text-brand hover:bg-elevated" onClick={() => setEditOpen(true)} type="button">Edit directory profile</button>
          )}
        </div>
        {editOpen && <FacultyProfileEditor member={member} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); onProfileUpdated(); onClose(); }} />}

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
          <NavigateToFacultyButton
            availability={availability}
            member={member}
            onNavigate={onNavigate}
          />
          {canMessage && (
            <MessageFacultyButton member={member} onOpenMessages={onOpenMessages} />
          )}
          {canMessage && (
            <button className="mt-3 inline-flex min-h-9 items-center rounded-lg bg-brand-fill px-3 py-2 text-[11px] font-semibold text-brand-on-fill" onClick={() => setRequestOpen((open) => !open)} type="button">
              Request availability
            </button>
          )}
          {requestOpen && canMessage && <AvailabilityRequestForm member={member} onClose={() => setRequestOpen(false)} />}
          {canManageAvailability && (
            <AvailabilityToggle
              availability={availability}
              availabilityLoading={availabilityLoading}
              availabilityQuery={availabilityQuery}
              canManageAvailability={canManageAvailability}
              member={member}
              refreshAvailability={refreshAvailability}
            />
          )}
        </div>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-faint">
            Weekly timetable
          </h3>
          {!member.account_linked ? (
            <p className="text-xs text-muted">No faculty account is linked, so timetable and availability are unknown.</p>
          ) : timetableError ? (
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

      </section>
    </div>
  );
}

function AvailabilityRequestForm({ member, onClose }) {
  const [reason,setReason]=useState(""); const [type,setType]=useState("normal"); const [mode,setMode]=useState("asap"); const [when,setWhen]=useState(""); const [message,setMessage]=useState(""); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [success,setSuccess]=useState("");
  async function submit(event){event.preventDefault();setBusy(true);setError("");setSuccess("");try{const requested_at=mode==='preferred'?new Date(`${when}:00+05:30`).toISOString():undefined;const result=await apiRequest('/faculty-requests/requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({faculty_id:member.id,reason,request_type:type,requested_mode:mode,...(requested_at?{requested_at}:{}),additional_message:message})});setSuccess(`Request ${result.public_id} sent. This is a request, not a confirmed appointment.`);setReason('');setMessage('');}catch(e){setError(e.message)}finally{setBusy(false)}}
  return <form className="mt-4 space-y-3 rounded-xl border border-line bg-elevated p-4" onSubmit={submit}>
    <h4 className="text-xs font-bold text-primary">Request time with {member.name}</h4>
    {error&&<p role="alert" className="text-xs text-status-unavailable">{error}</p>}{success&&<p role="status" className="text-xs text-status-available">{success}</p>}
    <label className="block text-[11px] text-muted">Reason <span className="text-status-unavailable">*</span><textarea className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-primary" maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <div className="grid grid-cols-2 gap-2"><label className="text-[11px] text-muted">Priority<select className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-primary" value={type} onChange={e=>setType(e.target.value)}><option value="normal">Normal</option><option value="urgent">Urgent</option></select></label><label className="text-[11px] text-muted">Time<select className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-primary" value={mode} onChange={e=>setMode(e.target.value)}><option value="asap">As soon as possible</option><option value="preferred">Choose time</option></select></label></div>
    {mode==='preferred'&&<label className="block text-[11px] text-muted">Preferred date and time (India time)<input className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-primary" type="datetime-local" required value={when} onChange={e=>setWhen(e.target.value)}/></label>}
    <label className="block text-[11px] text-muted">Additional message<textarea className="mt-1 w-full rounded-lg border border-line bg-surface p-2 text-xs text-primary" maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/></label>
    <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-brand-fill px-3 py-2 text-[11px] font-semibold text-brand-on-fill disabled:opacity-50" type="submit">{busy?'Sending…':'Send request'}</button><button className="rounded-lg px-3 py-2 text-[11px] font-semibold text-muted hover:bg-surface" onClick={onClose} type="button">Close</button></div>
    <p className="text-[10px] text-faint">Free according to timetable does not guarantee a meeting. Urgent requests follow the same request limits.</p>
  </form>
}

function FacultyProfileEditor({ member, onClose, onSaved }) {
  const [name, setName] = useState(member.name || "");
  const [designation, setDesignation] = useState(member.designation || "");
  const [department, setDepartment] = useState(member.department || "Computer Science & Engineering");
  const [email, setEmail] = useState(member.official_email || "");
  const [photoUrl, setPhotoUrl] = useState(member.photo_url || "");
  const [profileUrl, setProfileUrl] = useState(member.profile_url || "https://bmsit.ac.in/dep-cse.php");
  const [verification, setVerification] = useState(member.verification_status || "needs_verification");
  const [accountId, setAccountId] = useState(member.user_id ? String(member.user_id) : "");
  const [accounts, setAccounts] = useState([]);
  const [photoFile, setPhotoFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest(`/faculty/linkable-accounts?profileId=${member.id || ""}`)
      .then((rows) => setAccounts(Array.isArray(rows) ? rows : []))
      .catch((requestError) => setError(requestError.message || "Faculty accounts could not be loaded."));
  }, [member.id]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        name,
        designation: designation.trim() || null,
        department,
        subjects: member.subjects || [],
        staff_room: member.staff_room || null,
        phone: member.phone || null,
        photo_url: photoUrl.trim() || null,
        official_email: email.trim() || null,
        profile_url: profileUrl.trim() || null,
        verification_status: verification,
        ...(accountId ? { user_id: Number(accountId) } : (!member.user_id ? { user_id: null } : {})),
      };
      const saved = await apiRequest(member.id ? `/faculty/${member.id}` : "/faculty", {
        method: member.id ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (photoFile) {
        await apiRequest(`/faculty/${saved.id}/photo`, {
          method: "PUT",
          headers: { "content-type": photoFile.type },
          body: photoFile,
        });
      }
      onSaved();
    } catch (requestError) {
      setError(requestError.message || "Faculty profile could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 space-y-3 rounded-xl border border-brand-accent/40 bg-elevated p-4" onSubmit={submit}>
      <h3 className="text-sm font-bold text-primary">{member.id ? "Edit faculty profile" : "Add faculty profile"}</h3>
      {error && <p className="text-xs text-status-unavailable" role="alert">{error}</p>}
      <label className="block text-[11px] text-muted">Full name<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] text-muted">Designation<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={120} value={designation} onChange={(event) => setDesignation(event.target.value)} /></label>
        <label className="block text-[11px] text-muted">Department<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={120} required value={department} onChange={(event) => setDepartment(event.target.value)} /></label>
      </div>
      <label className="block text-[11px] text-muted">Official email<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={254} type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label className="block text-[11px] text-muted">Photo URL<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={500} type="url" value={photoUrl} onChange={(event) => setPhotoUrl(event.target.value)} /></label>
      <label className="block text-[11px] text-muted">Or upload photograph (JPEG, PNG or WebP, up to 3 MB)<input className="mt-1 block w-full text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand" accept="image/jpeg,image/png,image/webp" type="file" onChange={(event) => setPhotoFile(event.target.files?.[0] || null)} /></label>
      <label className="block text-[11px] text-muted">Official profile URL<input className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" maxLength={500} type="url" value={profileUrl} onChange={(event) => setProfileUrl(event.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] text-muted">Verification<select className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" value={verification} onChange={(event) => setVerification(event.target.value)}><option value="verified">Verified</option><option value="needs_verification">Needs verification</option><option value="missing_photo">Missing photograph</option></select></label>
        <label className="block text-[11px] text-muted">Link faculty account<select className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-primary" value={accountId} onChange={(event) => setAccountId(event.target.value)}><option value="">No account linked</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.email}</option>)}</select></label>
      </div>
      <div className="flex gap-2"><button className="rounded-lg bg-brand-fill px-3 py-2 text-[11px] font-semibold text-brand-on-fill disabled:opacity-50" disabled={busy} type="submit">{busy ? "Saving…" : "Save profile"}</button><button className="rounded-lg px-3 py-2 text-[11px] font-semibold text-muted hover:bg-surface" onClick={onClose} type="button">Cancel</button></div>
    </form>
  );
}

function Faculty({ onNavigate, onOpenMessages, simulatedAt, setSimulatedAt }) {
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [members, setMembers] = useState([]);
  const [selectedMember, setSelectedMember] = useState(null);
  const [createProfileOpen, setCreateProfileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [searchRevision, setSearchRevision] = useState(0);
  const [availabilityById, setAvailabilityById] = useState({});
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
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
      return true;
    } catch {
      setAvailabilityFailed(true);
      return false;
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

        <div className="w-full sm:max-w-sm">
          <label className="relative block">
            <Search
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              size={16}
            />
            <input
              aria-label="Search faculty"
              className="h-11 w-full rounded-xl border border-line bg-surface pl-10 pr-10 text-xs text-primary shadow-sm outline-none transition placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search faculty by name or initials..."
              type="search"
              value={query}
            />
            {query && (
              <button
                aria-label="Clear faculty search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint hover:bg-elevated hover:text-primary"
                onClick={() => setQuery("")}
                type="button"
              >
                <X aria-hidden="true" size={14} />
              </button>
            )}
          </label>
          {!loading && !error && (
            <p className="mt-2 text-[11px] text-faint" role="status">
              {members.length} {members.length === 1 ? "faculty member" : "faculty members"}
              {debouncedQuery ? ` matching “${debouncedQuery}”` : " in the directory"}
            </p>
          )}
          {user?.role === "admin" && !createProfileOpen && (
            <button className="mt-3 rounded-lg border border-line px-3 py-2 text-[11px] font-semibold text-brand hover:bg-elevated" onClick={() => setCreateProfileOpen(true)} type="button">Add faculty profile</button>
          )}
        </div>
      </div>

      {createProfileOpen && <FacultyProfileEditor member={{ name: "", designation: "", department: "Computer Science & Engineering", subjects: [], verification_status: "needs_verification" }} onClose={() => setCreateProfileOpen(false)} onSaved={() => { setCreateProfileOpen(false); setRetry((attempt) => attempt + 1); }} />}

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
              availabilityQuery={availabilityQuery}
              canManageAvailability={
                user?.role === "admin" ||
                (user?.role === "faculty" && member.user_id === user.id)
              }
              canMessage={user?.role === "student" && Boolean(member.user_id) && member.user_id !== user.id}
              key={member.id}
              member={member}
              onNavigate={onNavigate}
              onOpenMessages={onOpenMessages}
              onSelect={setSelectedMember}
              refreshAvailability={refreshAvailability}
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
          availabilityQuery={availabilityQuery}
          canManageAvailability={
            user?.role === "admin" ||
            (user?.role === "faculty" && selectedMember.user_id === user.id)
          }
          canMessage={user?.role === "student" && Boolean(selectedMember.user_id) && selectedMember.user_id !== user.id}
          canEditDirectory={user?.role === "admin"}
          onProfileUpdated={() => setRetry((attempt) => attempt + 1)}
          member={selectedMember}
          onNavigate={onNavigate}
          onOpenMessages={onOpenMessages}
          refreshAvailability={refreshAvailability}
          onClose={() => setSelectedMember(null)}
        />
      )}
    </section>
  );
}

export default Faculty;
