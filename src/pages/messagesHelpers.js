const INDIA_TIME_ZONE = "Asia/Kolkata";

function toDate(value) {
  if (!value) return null;
  const normalized =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value)
      ? `${value.replace(" ", "T")}Z`
      : value;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getInitials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function formatUnreadBadge(count) {
  if (!Number.isFinite(count) || count < 1) return null;
  return count > 9 ? "9+" : String(count);
}

export function formatRelativeTimeIndia(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return "";
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 45) return "Just now";

  const units = [
    [60, "second"],
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
    [4.35, "week"],
    [12, "month"],
    [Infinity, "year"],
  ];
  let valueInUnit = seconds;
  let unit = "second";
  for (const [divisor, nextUnit] of units) {
    unit = nextUnit;
    if (Math.abs(valueInUnit) < divisor) break;
    valueInUnit /= divisor;
  }

  return new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" }).format(
    Math.round(valueInUnit),
    unit,
  );
}

export function formatMessageTime(value) {
  const date = toDate(value);
  return date
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: INDIA_TIME_ZONE,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(date)
    : "";
}

export function getIndiaDayKey(value) {
  const date = toDate(value);
  if (!date) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: INDIA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function formatDayLabel(dayKey, now = new Date()) {
  if (!dayKey) return "";
  const today = getIndiaDayKey(now);
  const yesterdayDate = new Date(`${today}T00:00:00.000Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);
  if (dayKey === today) return "Today";
  if (dayKey === yesterday) return "Yesterday";

  const date = toDate(`${dayKey}T12:00:00+05:30`);
  return date
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: INDIA_TIME_ZONE,
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date)
    : dayKey;
}

function messageTime(message) {
  return toDate(message.created_at)?.getTime() ?? 0;
}

function compareMessages(first, second) {
  const timeDifference = messageTime(first) - messageTime(second);
  if (timeDifference !== 0) return timeDifference;
  return String(first.id).localeCompare(String(second.id), undefined, { numeric: true });
}

export function mergeMessages(current, incoming, currentUserId) {
  const merged = [...current];
  for (const message of incoming) {
    const existingIndex = merged.findIndex((entry) => entry.id === message.id);
    if (existingIndex >= 0) {
      merged[existingIndex] = { ...merged[existingIndex], ...message, optimistic: false };
      continue;
    }

    const optimisticIndex =
      message.sender_id === currentUserId
        ? merged.findIndex(
            (entry) =>
              entry.optimistic &&
              entry.sender_id === message.sender_id &&
              entry.body === message.body &&
              Math.abs(messageTime(entry) - messageTime(message)) < 120_000,
          )
        : -1;
    if (optimisticIndex >= 0) merged.splice(optimisticIndex, 1);
    merged.push({ ...message, optimistic: false });
  }

  return merged.sort(compareMessages);
}
