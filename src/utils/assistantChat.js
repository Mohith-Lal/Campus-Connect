export function inputToIso(value) {
  return value ? `${value}:00+05:30` : "";
}

export function buildAssistantHistory(entries) {
  return entries
    .filter((entry) =>
      entry &&
      !entry.error &&
      !entry.isError &&
      ["user", "assistant"].includes(entry.role) &&
      typeof entry.content === "string",
    )
    .slice(-10)
    .map(({ role, content }) => ({ role, content: content.slice(0, 1000) }));
}

const toolLabels = {
  searchFaculty: "Faculty search",
  getFacultyAvailability: "Live availability",
  getFacultyTimetable: "Timetable",
  findFacultyBySubject: "Subject lookup",
  listFreeFaculty: "Free faculty",
  searchCampusLocations: "Campus places",
  getUpcomingEvents: "Events",
  searchAnnouncements: "Announcements",
  searchCollegeInfo: "College info",
  getAcademicCalendar: "Academic calendar",
};

export function assistantToolLabel(name) {
  return toolLabels[name] || name;
}

export function isAssistantRateLimit(error) {
  const message = typeof error === "string" ? error : error?.message || "";
  return Number(error?.status) === 429 ||
    /assistant is busy|too many assistant requests|rate limit/i.test(message);
}

export function assistantErrorMessage(error) {
  const message = typeof error === "string" ? error : error?.message || "";
  const status = Number(error?.status);

  if (status === 401 || /authentication required|invalid or expired token/i.test(message)) {
    return null;
  }
  if (status === 503 || /AI assistant is not configured|temporarily unavailable/i.test(message)) {
    return "The assistant isn't set up yet. Ask your admin to add the API key.";
  }
  if (error instanceof TypeError || /failed to fetch|network error|fetch failed/i.test(message)) {
    return "Couldn't reach the server.";
  }
  if (isAssistantRateLimit(error)) {
    return message || "The assistant is busy. Please try again shortly.";
  }
  if (status === 502 || status === 504 || /could not complete your request|timed out/i.test(message)) {
    return message || "The assistant could not complete your request. Please try again.";
  }
  return message || "Something went wrong. Please try again.";
}
